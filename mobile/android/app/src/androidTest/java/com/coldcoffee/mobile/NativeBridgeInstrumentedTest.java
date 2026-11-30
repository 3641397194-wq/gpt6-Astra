/*
 * Copyright (C) 2026 ColdCoffee contributors.
 * SPDX-License-Identifier: GPL-3.0-only
 */
package com.coldcoffee.mobile;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.net.Uri;
import android.os.SystemClock;
import android.view.InputDevice;
import android.view.MotionEvent;
import android.webkit.WebView;

import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.lang.reflect.Field;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.SocketException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.Assert.*;

/** Runs against real Android Keystore, WebView, private prefs and URL connections. */
@RunWith(AndroidJUnit4.class)
public class NativeBridgeInstrumentedTest {
    private ActivityScenario<MainActivity> scenario;
    private NativeBridge bridge;
    private MainActivity activity;
    private WebView webView;

    @Before public void setUp() throws Exception {
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        InstrumentationRegistry.getInstrumentation().waitForIdleSync();
        assertTrue(context.getSharedPreferences("encrypted_vault_v1", Context.MODE_PRIVATE).edit().clear().commit());
    }

    private void launchApp() throws Exception {
        scenario = ActivityScenario.launch(MainActivity.class);
        scenario.onActivity(value -> {
            activity = value;
            try {
                Field nativeBridge = MainActivity.class.getDeclaredField("bridge");
                nativeBridge.setAccessible(true);
                bridge = (NativeBridge) nativeBridge.get(value);
                Field field = MainActivity.class.getDeclaredField("webView");
                field.setAccessible(true);
                webView = (WebView) field.get(value);
            } catch (Exception error) {
                throw new AssertionError(error);
            }
        });
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(15);
        boolean ready = false;
        while (System.nanoTime() < deadline) {
            // about:blank can also be "complete" before Android dispatches the real navigation.
            if ("true".equals(evaluate("document.readyState==='complete' "
                    + "&& document.querySelector('#settings-open')!==null"))) {
                ready = true;
                break;
            }
            Thread.sleep(50);
        }
        assertTrue("Packaged interface did not finish loading", ready);
        evaluate("window.__ccNativeTestEvents=[];"
                + "window.addEventListener('coldcoffee:native',e=>window.__ccNativeTestEvents.push(e.detail));'ready'");
    }

    @After public void tearDown() {
        if (scenario != null) scenario.close();
    }

    private void launchWithFixture(FixtureServer server, String key, String name) throws Exception {
        launchWithFixture(server, key, name, "chat");
    }

    private void launchWithFixture(FixtureServer server, String key, String name, String protocol) throws Exception {
        String id = "provider_upload_fixture";
        String base = "http://127.0.0.1:" + server.port() + "/v1";
        // Seed both documents before there is a WebView. A restart with the
        // old page's unload handlers racing this write could save a blank provider selection.
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        SecureStore vault = new SecureStore(context);
        JSONObject provider = new JSONObject().put("id", id).put("name", name).put("baseUrl", base)
                .put("protocol", protocol).put("apiKey", key).put("fileScope", UUID.randomUUID().toString());
        vault.write("providers", new JSONObject().put("providers", new JSONArray().put(provider)));
        vault.write("state", new JSONObject().put("providerId", id).put("model", "fixture-model"));
        launchApp();
        waitForWebState("document.querySelector('#selected-provider').textContent===" + JSONObject.quote(name), 10);
    }

    @Test public void packagedInterfaceRespondsToTouchAfterLaunch() throws Exception {
        launchApp();
        tapWebControl("#settings-open");
        waitForWebState("document.querySelector('#settings-dialog').open");
        tapWebControl("#settings-dialog [data-close]");
        waitForWebState("!document.querySelector('#settings-dialog').open");
        tapWebControl("[data-page='community']");
        waitForWebState("document.querySelector('#page-community').classList.contains('active')");
    }

    private void tapWebControl(String selector) throws Exception {
        String geometry = "(function(){"
                + "var el=document.querySelector(" + JSONObject.quote(selector) + ");if(!el)return JSON.stringify({hit:false});"
                + "el.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});"
                + "var rect=el.getBoundingClientRect();var scale=window.devicePixelRatio;"
                + "var x=rect.left+rect.width/2,y=rect.top+rect.height/2;"
                + "return JSON.stringify({x:x*scale,y:y*scale,hit:el.contains(document.elementFromPoint(x,y))});"
                + "})()";
        JSONObject point = decodedObject(evaluate(geometry));
        for (int index = 0; index < 40 && !point.getBoolean("hit"); index++) {
            SystemClock.sleep(50);
            point = decodedObject(evaluate(geometry));
        }
        assertTrue("Control is covered or offscreen: " + selector, point.getBoolean("hit"));
        Instrumentation runner = InstrumentationRegistry.getInstrumentation();
        float x = (float) point.getDouble("x");
        float y = (float) point.getDouble("y");
        runner.runOnMainSync(() -> {
            long start = SystemClock.uptimeMillis();
            MotionEvent down = MotionEvent.obtain(start, start, MotionEvent.ACTION_DOWN, x, y, 0);
            MotionEvent up = MotionEvent.obtain(start, start + 80, MotionEvent.ACTION_UP, x, y, 0);
            down.setSource(InputDevice.SOURCE_TOUCHSCREEN);
            up.setSource(InputDevice.SOURCE_TOUCHSCREEN);
            try {
                webView.dispatchTouchEvent(down);
                webView.dispatchTouchEvent(up);
            } finally {
                down.recycle();
                up.recycle();
            }
        });
    }

    private void waitForWebState(String expression) throws Exception {
        waitForWebState(expression, 5);
    }

    private void waitForWebState(String expression, int seconds) throws Exception {
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(seconds);
        while (System.nanoTime() < deadline) {
            if ("true".equals(evaluate(expression))) return;
            Thread.sleep(50);
        }
        fail("Packaged state not reached: " + expression + "; "
                + evaluate("JSON.stringify({picker:!!window.ColdCoffeeNative.getSelectedDocumentId(),"
                + "attachment:document.querySelector('#attachment-preview')?.textContent,"
                + "toast:document.querySelector('#toast')?.textContent,"
                + "provider:document.querySelector('#selected-provider')?.textContent})"));
    }

    @Test public void providerSecretsAreEncryptedAndNeverReturnedOrExportedIntoState() throws Exception {
        launchApp();
        String secret = "fixture_" + UUID.randomUUID();
        JSONObject saved = new JSONObject(bridge.saveProvider(new JSONObject()
                .put("id", "provider_one").put("name", "Isolated fixture")
                .put("baseUrl", "https://example.com/v1").put("protocol", "chat")
                .put("apiKey", secret).toString()));
        assertTrue(saved.getBoolean("ok"));
        assertTrue(saved.getJSONObject("provider").getBoolean("hasKey"));
        String fileScope = saved.getJSONObject("provider").getString("fileScope");
        assertFalse(saved.toString().contains(secret));
        String providers = bridge.getProviders();
        assertFalse(providers.contains(secret));
        assertFalse(providers.contains("apiKey"));
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        String disk = context.getSharedPreferences("encrypted_vault_v1", Context.MODE_PRIVATE).getAll().toString();
        assertFalse(disk.contains(secret));
        assertFalse(disk.contains("https://example.com"));
        assertTrue(new JSONObject(bridge.saveState(new JSONObject()
                .put("apiKey", secret).put("message", "accidental " + secret)
                .put("nested", new JSONObject().put("token", secret).put("keep", true)).toString())).getBoolean("ok"));
        JSONObject state = new JSONObject(bridge.getState());
        assertFalse(state.has("apiKey"));
        assertFalse(state.getJSONObject("nested").has("token"));
        assertTrue(state.getJSONObject("nested").getBoolean("keep"));
        assertFalse(state.toString().contains(secret));

        assertTrue(new JSONObject(bridge.saveProvider(new JSONObject()
                .put("id", "provider_one").put("name", "Renamed fixture")
                .put("baseUrl", "https://example.com/v1").put("protocol", "responses")
                .put("apiKey", "").toString())).getBoolean("ok"));
        JSONObject renamed = new JSONArray(bridge.getProviders()).getJSONObject(0);
        assertTrue(renamed.getBoolean("hasKey"));
        assertEquals("Protocol and display name do not change the file account", fileScope, renamed.getString("fileScope"));
        assertTrue(new JSONObject(bridge.saveProvider(new JSONObject()
                .put("id", "provider_one").put("name", "Changed fixture")
                .put("baseUrl", "https://example.com/v1").put("protocol", "responses")
                .put("apiKey", secret + "_new").toString())).getBoolean("ok"));
        assertNotEquals(fileScope, new JSONArray(bridge.getProviders()).getJSONObject(0).getString("fileScope"));
        assertTrue(new JSONObject(bridge.deleteProvider("provider_one")).getBoolean("ok"));
        assertEquals(0, new JSONArray(bridge.getProviders()).length());
    }

    @Test public void realUrlConnectionReturnsModelsAndCancelsUtf8Stream() throws Exception {
        launchApp();
        String secret = "fixture_" + UUID.randomUUID();
        try (FixtureServer server = new FixtureServer(secret)) {
            assertTrue(new JSONObject(bridge.saveProvider(new JSONObject()
                    .put("id", "provider_network").put("name", "Loopback fixture")
                    .put("baseUrl", "http://127.0.0.1:" + server.port() + "/v1")
                    .put("protocol", "chat").put("apiKey", secret).toString())).getBoolean("ok"));
            String modelsId = "models_" + UUID.randomUUID();
            bridge.startRequest(new JSONObject().put("id", modelsId).put("providerId", "provider_network")
                    .put("path", "/models").put("method", "GET").toString(), "");
            JSONArray modelsEvents = waitFor(modelsId, "done", 10);
            assertTrue(joinChunks(modelsEvents).contains("fixture-model"));
            assertEquals(200, findType(modelsEvents, "headers").getInt("status"));
            assertTrue(findType(modelsEvents, "headers").getJSONObject("headers")
                    .getString("content-type").contains("application/json"));

            String chatId = "chat_" + UUID.randomUUID();
            String body = "{\"model\":\"fixture-model\",\"stream\":true,\"messages\":["
                    + "{\"role\":\"user\",\"content\":[{\"type\":\"file\",\"file\":"
                    + "{\"filename\":\"fixture.apk\",\"file_data\":\"data:application/vnd.android.package-archive;base64,////ABEq\"}}]}]}";
            bridge.startRequest(new JSONObject().put("id", chatId).put("providerId", "provider_network")
                    .put("path", "/chat/completions").put("method", "POST").toString(), body);
            long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(10);
            JSONArray chatEvents;
            do {
                chatEvents = eventsFor(chatId);
                if (joinChunks(chatEvents).contains("你好🐈")) break;
                Thread.sleep(50);
            } while (System.nanoTime() < deadline);
            assertTrue("UTF-8 stream text must arrive intact", joinChunks(chatEvents).contains("你好🐈"));
            assertEquals("The native bridge must send raw JSON without re-escaping base64", body, server.chatRequest.get());
            bridge.cancelRequest(chatId);
            waitFor(chatId, "cancelled", 5);
            assertTrue("Native cancellation must close the upstream connection", server.streamClosed.await(5, TimeUnit.SECONDS));
            assertNull(server.failure.get());
        }
    }

    @Test public void packagedGplTextOpensAndRemoteFetchStaysBlocked() throws Exception {
        launchApp();
        evaluate("document.querySelector('#licenses-open').click();'opened'");
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(10);
        boolean opened = false;
        while (System.nanoTime() < deadline) {
            String result = evaluate("JSON.stringify({open:document.querySelector('#content-dialog').open,"
                    + "gpl:[...document.querySelectorAll('#content-body pre')].some(p=>"
                    + "p.textContent.includes('GNU GENERAL PUBLIC LICENSE')&&"
                    + "p.textContent.includes('Version 3, 29 June 2007')&&p.textContent.length>30000)})");
            JSONObject value = decodedObject(result);
            if (value.optBoolean("open") && value.optBoolean("gpl")) {
                opened = true;
                break;
            }
            Thread.sleep(50);
        }
        assertTrue("GPL body must load through same-origin WebView fetch in the actual About dialog", opened);
        evaluate("window.__ccRemoteFetch='pending';fetch('https://example.com/')"
                + ".then(()=>window.__ccRemoteFetch='unexpected').catch(()=>window.__ccRemoteFetch='blocked');'started'");
        deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(5);
        String remote = "";
        while (System.nanoTime() < deadline) {
            remote = evaluate("window.__ccRemoteFetch");
            if ("\"blocked\"".equals(remote) || "\"unexpected\"".equals(remote)) break;
            Thread.sleep(50);
        }
        assertEquals("Remote fetch must remain blocked by CSP and native resource interception", "\"blocked\"", remote);
    }

    @Test public void selectedContentUriDecodesAsBitmapWithoutGlobalContentAccess() throws Exception {
        launchApp();
        Instrumentation instrumentation = InstrumentationRegistry.getInstrumentation();
        Context context = instrumentation.getTargetContext();
        Uri image = Uri.parse("content://" + BuildConfig.APPLICATION_ID + ".test-images/sample.png");
        // Exercise the real ACTION_OPEN_DOCUMENT result path without depending on a picker UI.
        Intent reply = new Intent().setData(image).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        IntentFilter filter = new IntentFilter(Intent.ACTION_OPEN_DOCUMENT);
        filter.addCategory(Intent.CATEGORY_OPENABLE);
        filter.addDataType("*/*");
        Instrumentation.ActivityMonitor monitor = instrumentation.addMonitor(
                filter, new Instrumentation.ActivityResult(Activity.RESULT_OK, reply), true);
        try {
            evaluate("window.__ccImageResult={state:'waiting'};"
                    + "const old=document.querySelector('#native-image-fixture');if(old)old.remove();"
                    + "const input=document.createElement('input');input.id='native-image-fixture';input.type='file';"
                    + "input.accept='image/*';input.style.cssText='all:initial;position:fixed!important;"
                    + "left:8px!important;top:8px!important;width:240px!important;height:64px!important;"
                    + "z-index:2147483647!important;opacity:1!important;background:white!important;color:black!important';"
                    + "input.onchange=async()=>{try{const file=input.files[0];if(!file)throw Error('No selected file');"
                    + "const bitmap=await createImageBitmap(file);window.__ccImageResult={state:'ok',width:bitmap.width,"
                    + "height:bitmap.height,type:file.type,size:file.size};bitmap.close();}"
                    + "catch(error){window.__ccImageResult={state:'error',message:String(error)}}};"
                    + "document.body.append(input);'installed'");
            instrumentation.waitForIdleSync();
            AtomicReference<Float> density = new AtomicReference<>(1f);
            scenario.onActivity(value -> {
                density.set(value.getResources().getDisplayMetrics().density);
                value.getWindow().getDecorView().requestFocus();
                webView.requestFocusFromTouch();
            });
            float x = 32 * density.get();
            float y = 32 * density.get();
            long downTime = SystemClock.uptimeMillis();
            instrumentation.runOnMainSync(() -> {
                MotionEvent down = MotionEvent.obtain(
                        downTime, downTime, MotionEvent.ACTION_DOWN, x, y, 0);
                MotionEvent up = MotionEvent.obtain(
                        downTime, downTime + 80, MotionEvent.ACTION_UP, x, y, 0);
                down.setSource(InputDevice.SOURCE_TOUCHSCREEN);
                up.setSource(InputDevice.SOURCE_TOUCHSCREEN);
                try {
                    // Dispatch through the owning WebView instead of injecting at the
                    // display level, which is flaky when the emulator changes focus.
                    webView.dispatchTouchEvent(down);
                    webView.dispatchTouchEvent(up);
                } finally {
                    down.recycle();
                    up.recycle();
                }
            });
            long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(10);
            JSONObject result = new JSONObject();
            while (System.nanoTime() < deadline) {
                result = decodedObject(evaluate("JSON.stringify(window.__ccImageResult)"));
                if (!"waiting".equals(result.optString("state"))) break;
                Thread.sleep(50);
            }
            assertTrue("The real native file chooser must be invoked", monitor.getHits() > 0);
            assertEquals("Selected content:// file must reach createImageBitmap: " + result.optString("message"),
                    "ok", result.optString("state"));
            assertEquals(2, result.getInt("width"));
            assertEquals(3, result.getInt("height"));
            assertEquals("image/png", result.getString("type"));
            assertTrue(result.getInt("size") > 0);
            AtomicReference<Boolean> globalContent = new AtomicReference<>();
            scenario.onActivity(value -> globalContent.set(webView.getSettings().getAllowContentAccess()));
            assertFalse("User-selected content access must not require global content URL access", globalContent.get());
        } finally {
            instrumentation.removeMonitor(monitor);
        }
    }

    @Test public void visibleChatEntryChoosesAndUploadsSmallOriginalThroughNativeBridge() throws Exception {
        Instrumentation instrumentation = InstrumentationRegistry.getInstrumentation();
        Uri uri = Uri.parse("content://" + BuildConfig.APPLICATION_ID + ".test-images/native-file-fixture.apk");
        Intent reply = new Intent().setData(uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        IntentFilter filter = new IntentFilter(Intent.ACTION_OPEN_DOCUMENT);
        filter.addCategory(Intent.CATEGORY_OPENABLE);
        filter.addDataType("*/*");
        Instrumentation.ActivityMonitor monitor = instrumentation.addMonitor(
                filter, new Instrumentation.ActivityResult(Activity.RESULT_OK, reply), true);
        String key = "fixture_" + UUID.randomUUID();
        try (FixtureServer server = new FixtureServer(key)) {
            launchWithFixture(server, key, "Loopback file");
            tapWebControl("[data-page='chat']");
            waitForWebState("document.querySelector('#page-chat').classList.contains('active')");
            assertEquals("Upload must be explicitly labeled in the composer", "true",
                    evaluate("document.querySelector('#attach-open').textContent.trim()==='上传文件'"));
            assertEquals("The packaged input must not filter out document types", "\"\"",
                    evaluate("document.querySelector('#attachment-input').accept"));
            assertNull("No file transfer before the picker has a selection", server.fileRequest.get());
            tapWebControl("#attach-open");
            waitForWebState("document.querySelector('#messages').textContent.includes('file-fixture')", 15);
            assertTrue("The real document chooser must be invoked", monitor.getHits() > 0);
            assertFalse("The picked document has an opaque native handle", bridge.getSelectedDocumentId().isEmpty());
            String bytes = new String(server.fileRequest.get(), StandardCharsets.ISO_8859_1);
            assertTrue(bytes.contains("name=\"purpose\"\r\n\r\nuser_data"));
            assertTrue(bytes.contains("filename=\"native-file-fixture.apk\""));
            assertTrue(bytes.contains("\r\n\r\n\u00ff\u00ff\u00ff\0\u0011*\r\n"));
            assertNull("Raw storage must not send a chat completion", server.chatRequest.get());
            assertNull(server.failure.get());
            assertEquals("true", evaluate("document.querySelector('#attachment-preview').hidden"));
        } finally {
            instrumentation.removeMonitor(monitor);
        }
    }

    @Test public void uploadedNoteCanBeReadFromTheSameChatWithoutSelectingItAgain() throws Exception {
        Instrumentation instrumentation = InstrumentationRegistry.getInstrumentation();
        Uri uri = Uri.parse("content://" + BuildConfig.APPLICATION_ID + ".test-images/native-summary-note.txt");
        Intent reply = new Intent().setData(uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        IntentFilter filter = new IntentFilter(Intent.ACTION_OPEN_DOCUMENT);
        filter.addCategory(Intent.CATEGORY_OPENABLE);
        filter.addDataType("*/*");
        Instrumentation.ActivityMonitor monitor = instrumentation.addMonitor(
                filter, new Instrumentation.ActivityResult(Activity.RESULT_OK, reply), true);
        String key = "fixture_" + UUID.randomUUID();
        try (FixtureServer server = new FixtureServer(key)) {
            launchWithFixture(server, key, "File summary fixture", "responses");
            tapWebControl("[data-page='chat']");
            waitForWebState("document.querySelector('#page-chat').classList.contains('active')");
            evaluate("document.querySelector('#message-input').value='帮我总结这个文件'");
            tapWebControl("#attach-open");
            waitForWebState("document.querySelector('#chat-file-context').textContent.includes('正在引用：native-summary-note.txt')", 20);
            assertEquals("Upload must not send the typed draft", "\"帮我总结这个文件\"",
                    evaluate("document.querySelector('#message-input').value"));
            assertNull(server.chatRequest.get());
            tapWebControl("#send-message");
            waitForWebState("document.querySelector('.message.assistant .message-body')?.textContent.includes("
                    + JSONObject.quote(ImageFixtureProvider.SUMMARY_NOTE) + ")", 20);
            assertEquals("Only one picker invocation was needed", 1, monitor.getHits());
            assertNull(server.failure.get());
            assertFalse("The question must not include uploaded raw bytes", server.chatRequest.get().contains(ImageFixtureProvider.SUMMARY_NOTE));
        } finally {
            instrumentation.removeMonitor(monitor);
        }
    }

    @Test public void emptyExtensionlessDocumentUploadsDirectlyFromThePicker() throws Exception {
        Instrumentation instrumentation = InstrumentationRegistry.getInstrumentation();
        Uri uri = Uri.parse("content://" + BuildConfig.APPLICATION_ID + ".test-images/native-empty-fixture");
        Intent reply = new Intent().setData(uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        IntentFilter filter = new IntentFilter(Intent.ACTION_OPEN_DOCUMENT);
        filter.addCategory(Intent.CATEGORY_OPENABLE);
        filter.addDataType("*/*");
        Instrumentation.ActivityMonitor monitor = instrumentation.addMonitor(
                filter, new Instrumentation.ActivityResult(Activity.RESULT_OK, reply), true);
        String key = "fixture_" + UUID.randomUUID();
        try (FixtureServer server = new FixtureServer(key)) {
            launchWithFixture(server, key, "Empty file");
            tapWebControl("[data-page='chat']");
            waitForWebState("document.querySelector('#page-chat').classList.contains('active')");
            tapWebControl("#attach-open");
            waitForWebState("document.querySelector('#messages').textContent.includes('file-empty')", 15);
            assertTrue(monitor.getHits() > 0);
            String body = new String(server.fileRequest.get(), StandardCharsets.ISO_8859_1);
            assertTrue(body.contains("filename=\"native-empty-fixture\"\r\nContent-Type: application/octet-stream\r\n\r\n\r\n--"));
            assertNull(server.chatRequest.get());
            assertNull(server.failure.get());
        } finally {
            instrumentation.removeMonitor(monitor);
        }
    }

    @Test public void packagedComposerStreamsThreeGiBThroughExistingFilesEndpoint() throws Exception {
        Instrumentation instrumentation = InstrumentationRegistry.getInstrumentation();
        Uri uri = Uri.parse("content://" + BuildConfig.APPLICATION_ID + ".test-images/native-large-fixture.bin");
        Intent reply = new Intent().setData(uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        IntentFilter filter = new IntentFilter(Intent.ACTION_OPEN_DOCUMENT);
        filter.addCategory(Intent.CATEGORY_OPENABLE);
        filter.addDataType("*/*");
        Instrumentation.ActivityMonitor monitor = instrumentation.addMonitor(
                filter, new Instrumentation.ActivityResult(Activity.RESULT_OK, reply), true);
        String key = "fixture_" + UUID.randomUUID();
        long required = ImageFixtureProvider.LARGE_BYTES;
        try (FixtureServer server = new FixtureServer(key, required)) {
            launchWithFixture(server, key, "Loopback upload");
            tapWebControl("[data-page='chat']");
            waitForWebState("document.querySelector('#page-chat').classList.contains('active')");
            assertNull("No file transfer before the picker has a selection", server.largeDigest.get());
            tapWebControl("#attach-open");
            waitForWebState("document.querySelector('#attachment-preview').textContent.includes('3.00 GiB')", 20);
            assertTrue(monitor.getHits() > 0);
            waitForWebState("document.querySelector('#messages').textContent.includes('file-large-fixture')", 240);
            assertEquals(required, server.largeReceived.get().longValue());
            MessageDigest expected = MessageDigest.getInstance("SHA-256");
            byte[] zeros = new byte[256 * 1024];
            expected.update((byte) 0x43);
            long remaining = required - 2;
            while (remaining > 0) {
                int count = (int) Math.min(remaining, zeros.length);
                expected.update(zeros, 0, count);
                remaining -= count;
            }
            expected.update((byte) 0x79);
            assertArrayEquals("All original bytes must arrive intact", expected.digest(), server.largeDigest.get());
            assertNull(server.failure.get());
            android.util.Log.i("ColdCoffeeUploadTest", "Verified native chooser and upload: " + required + " bytes matched SHA-256");
        } finally {
            instrumentation.removeMonitor(monitor);
        }
    }

    private static JSONObject decodedObject(String value) throws Exception {
        return new JSONObject((String) new JSONArray("[" + value + "]").get(0));
    }

    private String evaluate(String code) throws Exception {
        CountDownLatch complete = new CountDownLatch(1);
        AtomicReference<String> result = new AtomicReference<>();
        activity.runOnUiThread(() -> webView.evaluateJavascript(code, value -> {
            result.set(value);
            complete.countDown();
        }));
        assertTrue("WebView evaluation timed out", complete.await(5, TimeUnit.SECONDS));
        return result.get();
    }

    private JSONArray eventsFor(String id) throws Exception {
        String value = evaluate("JSON.stringify((window.__ccNativeTestEvents||[]).filter(e=>e.id===" + JSONObject.quote(id) + "))");
        return new JSONArray((String) new JSONArray("[" + value + "]").get(0));
    }

    private JSONArray waitFor(String id, String type, int timeoutSeconds) throws Exception {
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(timeoutSeconds);
        JSONArray events;
        do {
            events = eventsFor(id);
            for (int index = 0; index < events.length(); index++) {
                JSONObject event = events.getJSONObject(index);
                if ("error".equals(event.optString("type"))) fail(event.optString("message"));
                if (type.equals(event.optString("type"))) return events;
            }
            Thread.sleep(50);
        } while (System.nanoTime() < deadline);
        throw new AssertionError("Native event timed out: " + type);
    }

    private static JSONObject findType(JSONArray events, String type) throws Exception {
        for (int index = 0; index < events.length(); index++) {
            JSONObject value = events.getJSONObject(index);
            if (type.equals(value.optString("type"))) return value;
        }
        throw new AssertionError("Missing event: " + type);
    }

    private static String joinChunks(JSONArray events) throws Exception {
        StringBuilder result = new StringBuilder();
        for (int index = 0; index < events.length(); index++) {
            JSONObject value = events.getJSONObject(index);
            if ("chunk".equals(value.optString("type"))) result.append(value.optString("text"));
        }
        return result.toString();
    }

    private static final class FixtureServer implements AutoCloseable {
        private final ServerSocket server;
        private final Thread thread;
        private final String secret;
        final CountDownLatch streamClosed = new CountDownLatch(1);
        final AtomicReference<Throwable> failure = new AtomicReference<>();
        final AtomicReference<String> chatRequest = new AtomicReference<>();
        final AtomicReference<byte[]> fileRequest = new AtomicReference<>();
        final AtomicReference<Long> largeReceived = new AtomicReference<>();
        final AtomicReference<byte[]> largeDigest = new AtomicReference<>();
        private final long largeExpected;
        private volatile boolean closed;

        FixtureServer(String secret) throws Exception {
            this(secret, 0);
        }

        FixtureServer(String secret, long largeExpected) throws Exception {
            this.secret = secret;
            this.largeExpected = largeExpected;
            server = new ServerSocket(0, 8, InetAddress.getByName("127.0.0.1"));
            thread = new Thread(() -> {
                try {
                    while (!closed) {
                        try (Socket socket = server.accept()) { handle(socket); }
                    }
                } catch (Throwable error) {
                    if (!closed) failure.set(error);
                }
            }, "ColdCoffee-native-fixture");
            thread.start();
        }
        int port() { return server.getLocalPort(); }
        private void handle(Socket socket) throws Exception {
            socket.setSoTimeout(10_000);
            InputStream input = socket.getInputStream();
            ByteArrayOutputStream headers = new ByteArrayOutputStream();
            int matched = 0, current;
            byte[] delimiter = {'\r', '\n', '\r', '\n'};
            while ((current = input.read()) != -1) {
                headers.write(current);
                if (headers.size() > 32 * 1024) throw new AssertionError("Fixture headers too large");
                matched = current == delimiter[matched] ? matched + 1 : (current == '\r' ? 1 : 0);
                if (matched == 4) break;
            }
            String headerText = headers.toString(StandardCharsets.UTF_8.name());
            if (!headerText.contains("Bearer " + secret)) throw new AssertionError("Fixture credential missing");
            long length = 0;
            for (String line : headerText.split("\r\n")) {
                if (line.toLowerCase(java.util.Locale.ROOT).startsWith("content-length:")) {
                    length = Long.parseLong(line.substring(line.indexOf(':') + 1).trim());
                }
            }
            if (largeExpected > 0 && headerText.startsWith("POST /v1/files ")) {
                receiveLarge(input, socket.getOutputStream(), headerText, length);
                return;
            }
            if (length > 256 * 1024) throw new AssertionError("Unexpected non-streamed test request");
            ByteArrayOutputStream bodyBytes = new ByteArrayOutputStream();
            for (int index = 0; index < length; index++) {
                int value = input.read();
                if (value == -1) throw new AssertionError("Fixture body is shorter than Content-Length");
                bodyBytes.write(value);
            }
            OutputStream output = socket.getOutputStream();
            if (headerText.startsWith("GET /v1/models ")) {
                byte[] body = "{\"data\":[{\"id\":\"fixture-model\"}]}".getBytes(StandardCharsets.UTF_8);
                output.write(("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: "
                        + body.length + "\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
                output.write(body); output.flush();
            } else if (headerText.startsWith("POST /v1/uploads ")) {
                // This existing provider implements Files only. No production server is needed.
                writeJSON(output, 404, "{\"error\":{\"message\":\"Fixture has no Uploads endpoint\"}}");
            } else if (headerText.startsWith("POST /v1/files ")) {
                if (!headerText.toLowerCase(java.util.Locale.ROOT).contains("multipart/form-data; boundary=")) {
                    throw new AssertionError("Fixture expected the standard multipart Files API");
                }
                fileRequest.set(bodyBytes.toByteArray());
                String fileBody = new String(fileRequest.get(), StandardCharsets.UTF_8);
                if (fileBody.contains("filename=\"native-summary-note.txt\"")) {
                    String contents = readNote(fileBody);
                    writeJSON(output, 200, new JSONObject().put("object", "file").put("id", "file-summary-note")
                            .put("bytes", contents.getBytes(StandardCharsets.UTF_8).length).toString());
                    return;
                }
                boolean empty = fileBody.contains("filename=\"native-empty-fixture\"");
                byte[] body = (empty ? "{\"object\":\"file\",\"id\":\"file-empty\",\"bytes\":0}"
                        : "{\"object\":\"file\",\"id\":\"file-fixture\",\"bytes\":6}").getBytes(StandardCharsets.UTF_8);
                output.write(("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: "
                        + body.length + "\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
                output.write(body); output.flush();
            } else if (headerText.startsWith("POST /v1/responses ") && fileRequest.get() != null) {
                String body = bodyBytes.toString(StandardCharsets.UTF_8.name());
                chatRequest.set(body);
                JSONArray turns = new JSONObject(body).getJSONArray("input");
                JSONArray parts = turns.getJSONObject(turns.length() - 1).getJSONArray("content");
                JSONObject file = parts.getJSONObject(1);
                if (parts.length() != 2 || !"帮我总结这个文件".equals(parts.getJSONObject(0).getString("text"))
                        || !"input_file".equals(file.getString("type")) || !"file-summary-note".equals(file.getString("file_id"))
                        || file.has("file_data")) throw new AssertionError("Missing scoped upload reference on question");
                String contents = readNote(new String(fileRequest.get(), StandardCharsets.UTF_8));
                writeJSON(output, 200, new JSONObject().put("output_text", "从已上传文档读到：" + contents).toString());
            } else {
                chatRequest.set(bodyBytes.toString(StandardCharsets.UTF_8.name()));
                output.write(("HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\n"
                        + "Cache-Control: no-cache\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
                byte[] text = "data: {\"choices\":[{\"delta\":{\"content\":\"你好🐈\"}}]}\n\n"
                        .getBytes(StandardCharsets.UTF_8);
                // A peer can close with FIN or reset while the fixture is
                // still writing. Both mean cancellation ended the actual socket.
                try {
                    for (byte value : text) { output.write(value); output.flush(); Thread.sleep(2); }
                    if (input.read() == -1) streamClosed.countDown();
                } catch (SocketException peerClosed) {
                    streamClosed.countDown();
                }
            }
        }

        private static String readNote(String multipart) {
            String marker = "Content-Type: text/plain\r\n\r\n";
            int position = multipart.indexOf(marker);
            int end = multipart.lastIndexOf("\r\n--");
            if (position < 0 || end < position + marker.length()) throw new AssertionError("Synthetic note missing");
            return multipart.substring(position + marker.length(), end);
        }

        private void receiveLarge(InputStream input, OutputStream output, String headers, long length) throws Exception {
            String marker = "multipart/form-data; boundary=";
            int start = headers.indexOf(marker);
            if (start < 0) throw new AssertionError("Missing multipart boundary");
            start += marker.length();
            String boundary = headers.substring(start, headers.indexOf("\r\n", start));
            byte[] prefix = ("--" + boundary + "\r\nContent-Disposition: form-data; name=\"purpose\"\r\n\r\nuser_data\r\n--"
                    + boundary + "\r\nContent-Disposition: form-data; name=\"file\"; filename=\"native-large-fixture.bin\"\r\n"
                    + "Content-Type: application/octet-stream\r\n\r\n").getBytes(StandardCharsets.UTF_8);
            byte[] suffix = ("\r\n--" + boundary + "--\r\n").getBytes(StandardCharsets.UTF_8);
            if (length != largeExpected + prefix.length + suffix.length
                    || !Arrays.equals(prefix, readExact(input, prefix.length))) {
                throw new AssertionError("Wrong multipart length or prefix");
            }
            MessageDigest sha = MessageDigest.getInstance("SHA-256");
            byte[] buffer = new byte[256 * 1024];
            long received = 0;
            while (received < largeExpected) {
                int count = input.read(buffer, 0, (int) Math.min(buffer.length, largeExpected - received));
                if (count < 0) throw new AssertionError("Raw file was truncated");
                sha.update(buffer, 0, count);
                received += count;
            }
            if (!Arrays.equals(suffix, readExact(input, suffix.length))) throw new AssertionError("Wrong multipart suffix");
            largeReceived.set(received);
            largeDigest.set(sha.digest());
            writeJSON(output, 200, "{\"object\":\"file\",\"id\":\"file-large-fixture\",\"bytes\":" + received + "}");
        }

        private static byte[] readExact(InputStream input, int length) throws Exception {
            byte[] values = new byte[length];
            for (int from = 0; from < length;) {
                int count = input.read(values, from, length - from);
                if (count < 0) throw new AssertionError("Multipart boundary was truncated");
                from += count;
            }
            return values;
        }

        private static void writeJSON(OutputStream output, int status, String json) throws Exception {
            byte[] body = json.getBytes(StandardCharsets.UTF_8);
            output.write(("HTTP/1.1 " + status + (status == 200 ? " OK" : " Not Found") + "\r\nContent-Type: application/json\r\n"
                    + "Content-Length: " + body.length + "\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
            output.write(body);
            output.flush();
        }
        @Override public void close() throws Exception {
            closed = true;
            server.close();
            thread.interrupt();
            thread.join(2000);
        }
    }
}
