/*
 * Copyright (C) 2026 ColdCoffee contributors.
 * SPDX-License-Identifier: GPL-3.0-only
 */
package com.coldcoffee.mobile;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;

import java.io.File;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.RandomAccessFile;
import java.nio.charset.StandardCharsets;

/** Non-exported debug fixtures; absent from release APKs. */
public final class ImageFixtureProvider extends ContentProvider {
    static final long LARGE_BYTES = 3L * 1024 * 1024 * 1024 + 257;
    static final String SUMMARY_NOTE = "独立验收记号：桦木 407；闭环值：松塔 82";
    @Override public boolean onCreate() { return true; }

    private synchronized File fixture(Uri uri) throws FileNotFoundException {
        if ("/native-summary-note.txt".equals(uri.getPath())) {
            File note = new File(getContext().getCacheDir(), "native-summary-note.txt");
            byte[] contents = SUMMARY_NOTE.getBytes(StandardCharsets.UTF_8);
            if (note.length() != contents.length) {
                try (FileOutputStream output = new FileOutputStream(note)) {
                    output.write(contents);
                } catch (Exception error) {
                    throw new FileNotFoundException("Synthetic note creation failed");
                }
            }
            return note;
        }
        if ("/native-empty-fixture".equals(uri.getPath())) {
            File empty = new File(getContext().getCacheDir(), "native-empty-fixture");
            if (!empty.isFile() || empty.length() != 0) {
                try (RandomAccessFile target = new RandomAccessFile(empty, "rw")) {
                    target.setLength(0);
                } catch (Exception error) {
                    throw new FileNotFoundException("Synthetic empty file creation failed");
                }
            }
            return empty;
        }
        if ("/native-large-fixture.bin".equals(uri.getPath())) {
            File file = new File(getContext().getCacheDir(), "native-large-fixture.bin");
            if (file.length() != LARGE_BYTES) {
                try (RandomAccessFile target = new RandomAccessFile(file, "rw")) {
                    target.setLength(LARGE_BYTES);
                    target.seek(0);
                    target.write(0x43);
                    target.seek(LARGE_BYTES - 1);
                    target.write(0x79);
                } catch (Exception error) {
                    throw new FileNotFoundException("Synthetic sparse file creation failed");
                }
            }
            return file;
        }
        if ("/native-file-fixture.apk".equals(uri.getPath())) {
            File file = new File(getContext().getCacheDir(), "native-file-fixture.apk");
            // Opening the same picker URI must not rewrite a selected file:
            // WebView reads metadata before opening the stream asynchronously.
            if (file.length() != 6) {
                try (FileOutputStream output = new FileOutputStream(file)) {
                    output.write(new byte[]{(byte) 255, (byte) 255, (byte) 255, 0, 17, 42});
                } catch (Exception error) {
                    throw new FileNotFoundException("Synthetic file creation failed");
                }
            }
            return file;
        }
        if (!"/sample.png".equals(uri.getPath())) throw new FileNotFoundException("Unknown fixture");
        File image = new File(getContext().getCacheDir(), "native-image-fixture.png");
        if (!image.isFile()) {
            Bitmap bitmap = Bitmap.createBitmap(2, 3, Bitmap.Config.ARGB_8888);
            bitmap.eraseColor(Color.rgb(217, 71, 88));
            try (FileOutputStream output = new FileOutputStream(image)) {
                if (!bitmap.compress(Bitmap.CompressFormat.PNG, 100, output)) {
                    throw new FileNotFoundException("Fixture image encoding failed");
                }
            } catch (Exception error) {
                throw new FileNotFoundException("Fixture image creation failed");
            } finally {
                bitmap.recycle();
            }
        }
        return image;
    }

    @Override public String getType(Uri uri) {
        if ("/native-summary-note.txt".equals(uri.getPath())) return "text/plain";
        if ("/native-large-fixture.bin".equals(uri.getPath()) || "/native-empty-fixture".equals(uri.getPath())) return "application/octet-stream";
        return "/native-file-fixture.apk".equals(uri.getPath()) ? "application/vnd.android.package-archive" : "image/png";
    }

    @Override public Cursor query(Uri uri, String[] projection, String selection,
                                  String[] selectionArgs, String sortOrder) {
        try {
            File file = fixture(uri);
            MatrixCursor result = new MatrixCursor(
                    new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE});
            result.addRow(new Object[]{file.getName(), file.length()});
            return result;
        } catch (FileNotFoundException error) {
            return new MatrixCursor(new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE});
        }
    }

    @Override public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        if (!"r".equals(mode)) throw new FileNotFoundException("Read-only fixture");
        return ParcelFileDescriptor.open(fixture(uri), ParcelFileDescriptor.MODE_READ_ONLY);
    }

    @Override public Uri insert(Uri uri, ContentValues values) {
        throw new UnsupportedOperationException("Read-only fixture");
    }
    @Override public int delete(Uri uri, String selection, String[] selectionArgs) {
        throw new UnsupportedOperationException("Read-only fixture");
    }
    @Override public int update(Uri uri, ContentValues values, String selection, String[] selectionArgs) {
        throw new UnsupportedOperationException("Read-only fixture");
    }
}
