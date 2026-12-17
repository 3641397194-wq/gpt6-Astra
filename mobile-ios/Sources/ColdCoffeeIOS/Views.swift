// SPDX-License-Identifier: GPL-3.0-only
// ColdCoffee iOS v5.0 — Neon Obsidian Violet / Crimson
import SwiftUI
import PhotosUI
import UniformTypeIdentifiers

// MARK: - v5.0 Neon Obsidian Violet / Crimson Design System

private enum ColdCoffeePalette {
    static let canvas = Color(red: 0.027, green: 0.024, blue: 0.043)          // #07060B
    static let surfaceElevated = Color(red: 0.071, green: 0.059, blue: 0.118) // #120F1E
    static let surfaceDeep = Color(red: 0.090, green: 0.075, blue: 0.149)     // #171326
    static let glassCard = Color(red: 0.071, green: 0.059, blue: 0.110).opacity(0.82)
    static let glassBorder = Color(red: 0.659, green: 0.333, blue: 0.969).opacity(0.24)
    static let glassBorderActive = Color(red: 0.957, green: 0.247, blue: 0.369).opacity(0.52)

    static let violet = Color(red: 0.659, green: 0.333, blue: 0.969)          // #A855F7
    static let violetGlow = Color(red: 0.753, green: 0.518, blue: 0.988)      // #C084FC
    static let violetSoft = Color(red: 0.659, green: 0.333, blue: 0.969).opacity(0.16)

    static let crimson = Color(red: 0.957, green: 0.247, blue: 0.369)         // #F43F5E
    static let crimsonDeep = Color(red: 0.882, green: 0.114, blue: 0.282)     // #E11D48
    static let crimsonSoft = Color(red: 0.957, green: 0.247, blue: 0.369).opacity(0.16)

    static let cyan = Color(red: 0.133, green: 0.827, blue: 0.933)            // #22D3EE
    static let cyanSoft = Color(red: 0.133, green: 0.827, blue: 0.933).opacity(0.15)
    static let emerald = Color(red: 0.063, green: 0.725, blue: 0.506)         // #10B981
    static let emeraldSoft = Color(red: 0.063, green: 0.725, blue: 0.506).opacity(0.16)

    static let textPrimary = Color(red: 0.973, green: 0.969, blue: 0.988)     // #F8F7FC
    static let textSecondary = Color(red: 0.631, green: 0.608, blue: 0.722)   // #A19BB8
    static let textMuted = Color(red: 0.420, green: 0.392, blue: 0.510)       // #6B6482

    static let accentGradient = LinearGradient(
        colors: [violet, crimsonDeep],
        startPoint: .topLeading,
        endPoint: .bottomTrailing
    )

    static let heroGradient = LinearGradient(
        colors: [
            Color(red: 0.125, green: 0.075, blue: 0.212).opacity(0.94),
            Color(red: 0.055, green: 0.043, blue: 0.094).opacity(0.96),
            Color(red: 0.180, green: 0.051, blue: 0.118).opacity(0.92),
        ],
        startPoint: .topLeading,
        endPoint: .bottomTrailing
    )

    static let hudBeamGradient = LinearGradient(
        colors: [violet, cyan, crimson],
        startPoint: .leading,
        endPoint: .trailing
    )

    static let sparkGradient = LinearGradient(
        colors: [cyan, violet, crimson],
        startPoint: .top,
        endPoint: .bottom
    )

    static func phaseColor(for phase: AppModel.ExecutionPhase) -> Color {
        switch phase {
        case .ready, .verified: return emerald
        case .thinking: return violetGlow
        case .toolExec: return cyan
        case .streaming: return crimson
        case .fault: return crimsonDeep
        }
    }

    static func phaseFill(for phase: AppModel.ExecutionPhase) -> Color {
        switch phase {
        case .ready, .verified: return emeraldSoft
        case .thinking: return violetSoft
        case .toolExec: return cyanSoft
        case .streaming, .fault: return crimsonSoft
        }
    }
}

private struct ObsidianBackdrop: View {
    var body: some View {
        ZStack {
            ColdCoffeePalette.canvas
            RadialGradient(
                colors: [ColdCoffeePalette.violet.opacity(0.16), Color.clear],
                center: .topLeading,
                startRadius: 20,
                endRadius: 340
            )
            RadialGradient(
                colors: [ColdCoffeePalette.crimson.opacity(0.11), Color.clear],
                center: .topTrailing,
                startRadius: 10,
                endRadius: 300
            )
        }
        .ignoresSafeArea()
    }
}

private struct ObsidianGlassCardModifier: ViewModifier {
    var fill: Color = ColdCoffeePalette.glassCard
    var border: Color = ColdCoffeePalette.glassBorder
    var cornerRadius: CGFloat = 20

    func body(content: Content) -> some View {
        content
            .background(fill)
            .overlay(
                RoundedRectangle(cornerRadius: cornerRadius)
                    .stroke(border, lineWidth: 1)
            )
            .clipShape(RoundedRectangle(cornerRadius: cornerRadius))
            .shadow(color: Color.black.opacity(0.45), radius: 14, x: 0, y: 8)
    }
}

private extension View {
    func obsidianGlassCard(
        fill: Color = ColdCoffeePalette.glassCard,
        border: Color = ColdCoffeePalette.glassBorder,
        cornerRadius: CGFloat = 20
    ) -> some View {
        modifier(ObsidianGlassCardModifier(fill: fill, border: border, cornerRadius: cornerRadius))
    }
}

// MARK: - Electric Purple Lightning Shapes & Cinematic Boot Splash

private struct LightningBoltShape: Shape {
    func path(in rect: CGRect) -> Path {
        var path = Path()
        let w = rect.width
        let h = rect.height
        path.move(to: CGPoint(x: w * 0.54, y: 0))
        path.addLine(to: CGPoint(x: w * 0.45, y: h * 0.16))
        path.addLine(to: CGPoint(x: w * 0.53, y: h * 0.22))
        path.addLine(to: CGPoint(x: w * 0.41, y: h * 0.39))
        path.addLine(to: CGPoint(x: w * 0.51, y: h * 0.47))
        path.addLine(to: CGPoint(x: w * 0.39, y: h * 0.66))
        path.addLine(to: CGPoint(x: w * 0.49, y: h * 0.74))
        path.addLine(to: CGPoint(x: w * 0.38, y: h))
        return path
    }
}

private struct LightningForkShape: Shape {
    func path(in rect: CGRect) -> Path {
        var path = Path()
        let w = rect.width
        let h = rect.height
        path.move(to: CGPoint(x: w * 0.45, y: h * 0.16))
        path.addLine(to: CGPoint(x: w * 0.30, y: h * 0.26))
        path.addLine(to: CGPoint(x: w * 0.35, y: h * 0.31))
        path.addLine(to: CGPoint(x: w * 0.21, y: h * 0.40))

        path.move(to: CGPoint(x: w * 0.51, y: h * 0.47))
        path.addLine(to: CGPoint(x: w * 0.69, y: h * 0.55))
        path.addLine(to: CGPoint(x: w * 0.64, y: h * 0.61))
        path.addLine(to: CGPoint(x: w * 0.80, y: h * 0.70))

        path.move(to: CGPoint(x: w * 0.41, y: h * 0.39))
        path.addLine(to: CGPoint(x: w * 0.25, y: h * 0.48))
        path.addLine(to: CGPoint(x: w * 0.17, y: h * 0.56))
        return path
    }
}

private struct HUDLightningArcShape: Shape {
    func path(in rect: CGRect) -> Path {
        var path = Path()
        let w = rect.width
        let midY = rect.midY
        path.move(to: CGPoint(x: w * 0.08, y: midY))
        path.addLine(to: CGPoint(x: w * 0.18, y: midY - 7))
        path.addLine(to: CGPoint(x: w * 0.24, y: midY + 6))
        path.addLine(to: CGPoint(x: w * 0.32, y: midY - 4))
        path.addLine(to: CGPoint(x: w * 0.43, y: midY + 7))
        path.addLine(to: CGPoint(x: w * 0.50, y: midY - 8))
        path.addLine(to: CGPoint(x: w * 0.58, y: midY + 4))
        path.addLine(to: CGPoint(x: w * 0.69, y: midY - 7))
        path.addLine(to: CGPoint(x: w * 0.77, y: midY + 6))
        path.addLine(to: CGPoint(x: w * 0.86, y: midY - 4))
        path.addLine(to: CGPoint(x: w * 0.92, y: midY))
        return path
    }
}

private struct HUDCrimsonSparkShape: Shape {
    func path(in rect: CGRect) -> Path {
        var path = Path()
        let w = rect.width
        let midY = rect.midY
        path.move(to: CGPoint(x: w * 0.18, y: midY - 7))
        path.addLine(to: CGPoint(x: w * 0.22, y: midY - 14))
        path.addLine(to: CGPoint(x: w * 0.27, y: midY - 11))

        path.move(to: CGPoint(x: w * 0.50, y: midY - 8))
        path.addLine(to: CGPoint(x: w * 0.55, y: midY - 15))
        path.addLine(to: CGPoint(x: w * 0.60, y: midY - 10))

        path.move(to: CGPoint(x: w * 0.69, y: midY - 7))
        path.addLine(to: CGPoint(x: w * 0.74, y: midY - 14))
        path.addLine(to: CGPoint(x: w * 0.79, y: midY - 11))
        return path
    }
}

struct ColdCoffeeBootSplashView: View {
    let onFinish: () -> Void
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var boltTrim: CGFloat = 0
    @State private var ringExpanded = false
    @State private var emblemVisible = false
    @State private var chargeProgress: CGFloat = 0
    @State private var didFinish = false

    private func finishOnce() {
        guard !didFinish else { return }
        didFinish = true
        onFinish()
    }

    var body: some View {
        ZStack {
            ColdCoffeePalette.canvas.ignoresSafeArea()
            RadialGradient(
                colors: [ColdCoffeePalette.violet.opacity(0.42), ColdCoffeePalette.canvas.opacity(0.95)],
                center: .center,
                startRadius: 16,
                endRadius: 340
            )
            .ignoresSafeArea()

            // Multi-layer electric purple lightning bolt + crimson fork
            ZStack {
                LightningBoltShape()
                    .trim(from: 0, to: boltTrim)
                    .stroke(ColdCoffeePalette.violet, style: StrokeStyle(lineWidth: 11, lineCap: .round, lineJoin: .round))
                    .blur(radius: 6)
                LightningBoltShape()
                    .trim(from: 0, to: boltTrim)
                    .stroke(
                        LinearGradient(
                            colors: [ColdCoffeePalette.violet, Color(red: 0.914, green: 0.835, blue: 1.0), .white, ColdCoffeePalette.crimson],
                            startPoint: .top,
                            endPoint: .bottom
                        ),
                        style: StrokeStyle(lineWidth: 4, lineCap: .round, lineJoin: .round)
                    )
                    .blur(radius: 1.2)
                LightningBoltShape()
                    .trim(from: 0, to: boltTrim)
                    .stroke(Color.white, style: StrokeStyle(lineWidth: 1.6, lineCap: .round, lineJoin: .round))
                LightningForkShape()
                    .trim(from: 0, to: boltTrim)
                    .stroke(ColdCoffeePalette.crimson, style: StrokeStyle(lineWidth: 1.8, lineCap: .round, lineJoin: .round))
                    .shadow(color: ColdCoffeePalette.crimson.opacity(0.85), radius: 5)
            }
            .ignoresSafeArea()
            .allowsHitTesting(false)

            // Dual expanding violet/crimson plasma shockwave rings
            Circle()
                .stroke(ColdCoffeePalette.violet, lineWidth: 2)
                .frame(width: 96, height: 96)
                .scaleEffect(ringExpanded ? 2.4 : 0.45)
                .opacity(ringExpanded ? 0 : 0.92)
                .shadow(color: ColdCoffeePalette.violetGlow.opacity(0.8), radius: 12)
                .allowsHitTesting(false)

            Circle()
                .stroke(ColdCoffeePalette.crimson, lineWidth: 1.6)
                .frame(width: 96, height: 96)
                .scaleEffect(ringExpanded ? 2.05 : 0.45)
                .opacity(ringExpanded ? 0 : 0.78)
                .shadow(color: ColdCoffeePalette.crimson.opacity(0.7), radius: 10)
                .allowsHitTesting(false)

            VStack(spacing: 14) {
                Image("BrandPortrait")
                    .resizable()
                    .scaledToFill()
                    .frame(width: 78, height: 78)
                    .clipShape(RoundedRectangle(cornerRadius: 21))
                    .padding(3)
                    .background(ColdCoffeePalette.accentGradient)
                    .clipShape(RoundedRectangle(cornerRadius: 24))
                    .shadow(color: ColdCoffeePalette.violet.opacity(0.68), radius: 22)
                    .scaleEffect(emblemVisible ? 1.0 : 0.72)
                    .opacity(emblemVisible ? 1.0 : 0.0)

                HStack(spacing: 2) {
                    Text("冷咖啡")
                        .font(.system(size: 28, weight: .heavy, design: .rounded))
                        .foregroundStyle(ColdCoffeePalette.textPrimary)
                    Text(".")
                        .font(.system(size: 28, weight: .heavy, design: .rounded))
                        .foregroundStyle(ColdCoffeePalette.crimson)
                }
                .shadow(color: ColdCoffeePalette.violet.opacity(0.75), radius: 14)
                .opacity(emblemVisible ? 1.0 : 0.0)

                Text("v5.0 OBSIDIAN · ELECTRIC CORE")
                    .font(.system(size: 10, weight: .bold, design: .monospaced))
                    .tracking(2.0)
                    .foregroundStyle(ColdCoffeePalette.violetGlow)
                    .opacity(emblemVisible ? 1.0 : 0.0)

                ZStack(alignment: .leading) {
                    Capsule()
                        .fill(ColdCoffeePalette.violetSoft)
                        .overlay(Capsule().stroke(ColdCoffeePalette.violet.opacity(0.35), lineWidth: 1))
                        .frame(width: 176, height: 5)
                    Capsule()
                        .fill(ColdCoffeePalette.hudBeamGradient)
                        .frame(width: max(6, 176 * chargeProgress), height: 5)
                        .shadow(color: ColdCoffeePalette.violetGlow.opacity(0.9), radius: 8)
                }
                .padding(.top, 4)

                Text("轻触跳过")
                    .font(.system(size: 10, design: .monospaced))
                    .foregroundStyle(ColdCoffeePalette.textMuted)
                    .padding(.top, 4)
            }
            .padding(24)
        }
        .contentShape(Rectangle())
        .onTapGesture {
            finishOnce()
        }
        .task {
            if reduceMotion {
                finishOnce()
                return
            }
            withAnimation(.easeOut(duration: 0.36)) {
                boltTrim = 1.0
            }
            withAnimation(.easeOut(duration: 0.44).delay(0.10)) {
                emblemVisible = true
            }
            withAnimation(.easeOut(duration: 0.88).delay(0.12)) {
                ringExpanded = true
            }
            withAnimation(.easeInOut(duration: 0.92).delay(0.10)) {
                chargeProgress = 1.0
            }
            try? await Task.sleep(nanoseconds: 1_120_000_000)
            finishOnce()
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("冷咖啡 v5.0 启动动画，轻触跳过")
    }
}

// MARK: - Root Shell

struct RootView: View {
    @EnvironmentObject private var model: AppModel

    var body: some View {
        TabView(selection: $model.tab) {
            HomeView()
                .tabItem { Label("首页", systemImage: "house") }
                .tag(AppModel.Tab.home)
            ChatView()
                .tabItem { Label("对话", systemImage: "bubble.left.and.bubble.right") }
                .tag(AppModel.Tab.chat)
            WorkView()
                .tabItem { Label("工作台", systemImage: "wrench.and.screwdriver") }
                .tag(AppModel.Tab.work)
            CommunityView()
                .tabItem { Label("社区", systemImage: "person.3") }
                .tag(AppModel.Tab.community)
        }
        .tint(ColdCoffeePalette.violet)
        .background(ColdCoffeePalette.canvas.ignoresSafeArea())
        .alert("需要处理", isPresented: Binding(get: { model.errorMessage != nil }, set: { if !$0 { model.errorMessage = nil } })) {
            Button("知道了") { model.errorMessage = nil }
        } message: {
            Text(model.errorMessage ?? "")
        }
    }
}

// MARK: - Home View

struct HomeView: View {
    @EnvironmentObject private var model: AppModel
    @State private var showingProvider = false

    var body: some View {
        NavigationStack {
            ZStack {
                ObsidianBackdrop()
                ScrollView {
                    VStack(alignment: .leading, spacing: 18) {
                        Header(title: "冷咖啡 · iOS", subtitle: "v5.0 OBSIDIAN · 付费 API 中转与对话")

                        VStack(alignment: .leading, spacing: 10) {
                            Text("COLDCOFFEE v5.0 · 暗夜紫晶")
                                .font(.system(size: 10, weight: .bold, design: .monospaced))
                                .tracking(1.6)
                                .foregroundStyle(ColdCoffeePalette.violetGlow)
                            Text("手机端，也能随时接入")
                                .font(.system(size: 29 * model.fontScale, weight: .bold, design: .rounded))
                                .foregroundStyle(ColdCoffeePalette.textPrimary)
                            Text("连接中转后，优先显示 GPT-6.3 Astra 和 GPT-6.2 Sol。")
                                .font(.system(size: 15 * model.fontScale, weight: .medium))
                                .foregroundStyle(ColdCoffeePalette.textSecondary)
                        }
                        .padding(18)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(ColdCoffeePalette.heroGradient)
                        .overlay(
                            RoundedRectangle(cornerRadius: 22)
                                .stroke(ColdCoffeePalette.violet.opacity(0.36), lineWidth: 1)
                        )
                        .clipShape(RoundedRectangle(cornerRadius: 22))
                        .shadow(color: ColdCoffeePalette.violet.opacity(0.22), radius: 18, x: 0, y: 8)

                        LiveExecutionHUDCard()

                        ProviderCard(provider: model.provider, connected: !model.apiKey.isEmpty) {
                            showingProvider = true
                        }

                        Button {
                            if model.loadModels() != nil { model.tab = .chat }
                        } label: {
                            Label("连接并读取模型  →", systemImage: "arrow.right")
                                .frame(maxWidth: .infinity)
                        }
                        .buttonStyle(PrimaryButtonStyle())

                        StatusCard(text: model.status)

                        VStack(alignment: .leading, spacing: 8) {
                            Text("冷咖啡付费中转 · 电脑 / Android / iOS")
                                .font(.footnote)
                                .foregroundStyle(ColdCoffeePalette.textMuted)
                            Link("访问 coldcoffeeai.com", destination: PublicServices.website)
                                .font(.footnote.weight(.semibold))
                                .foregroundStyle(ColdCoffeePalette.cyan)
                        }
                        .padding(.horizontal, 2)
                    }
                    .padding(20)
                }
            }
            .sheet(isPresented: $showingProvider) {
                ProviderSheet()
                    .environmentObject(model)
            }
        }
    }
}

// MARK: - Live AI Execution HUD & Mini Topology Components

private struct LiveExecutionHUDCard: View {
    @EnvironmentObject private var model: AppModel
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var lightningPulse = false

    private var phaseColor: Color { ColdCoffeePalette.phaseColor(for: model.executionPhase) }
    private var phaseFill: Color { ColdCoffeePalette.phaseFill(for: model.executionPhase) }
    private var isSurging: Bool {
        model.executionPhase == .thinking || model.executionPhase == .toolExec || model.executionPhase == .streaming
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 11) {
            HStack(spacing: 8) {
                Circle()
                    .fill(phaseColor)
                    .frame(width: 8, height: 8)
                    .shadow(color: phaseColor, radius: 5)
                Text("LIVE AI HUD")
                    .font(.system(size: 10, weight: .bold, design: .monospaced))
                    .tracking(1.1)
                    .foregroundStyle(ColdCoffeePalette.textSecondary)
                Text(model.executionPhase.rawValue)
                    .font(.system(size: 9.5, weight: .bold, design: .monospaced))
                    .foregroundStyle(phaseColor)
                    .padding(.horizontal, 8)
                    .padding(.vertical, 3)
                    .background(phaseFill)
                    .overlay(Capsule().stroke(phaseColor.opacity(0.45), lineWidth: 1))
                    .clipShape(Capsule())
                Spacer(minLength: 4)
                Text(String(format: "%.1f tok/s", model.tokensPerSecond))
                    .font(.system(size: 10, weight: .bold, design: .monospaced))
                    .foregroundStyle(ColdCoffeePalette.cyan)
                    .padding(.horizontal, 7)
                    .padding(.vertical, 3)
                    .background(ColdCoffeePalette.cyanSoft)
                    .clipShape(RoundedRectangle(cornerRadius: 7))
                Button(model.isDemoHudRunning ? "停止" : "演练") {
                    model.toggleHudDemo()
                }
                .font(.system(size: 10, weight: .bold, design: .monospaced))
                .foregroundStyle(model.isDemoHudRunning ? ColdCoffeePalette.crimson : ColdCoffeePalette.violetGlow)
                .padding(.horizontal, 8)
                .padding(.vertical, 4)
                .background(model.isDemoHudRunning ? ColdCoffeePalette.crimsonSoft : ColdCoffeePalette.violetSoft)
                .overlay(
                    RoundedRectangle(cornerRadius: 7)
                        .stroke(model.isDemoHudRunning ? ColdCoffeePalette.crimson.opacity(0.5) : ColdCoffeePalette.violet.opacity(0.4), lineWidth: 1)
                )
                .clipShape(RoundedRectangle(cornerRadius: 7))
                .buttonStyle(.plain)
            }

            // ColdCoffee Official Relay Exclusive Linkage Strip
            RelayLinkageStrip()

            // 4-Node Mini Topology Strip with Electric Purple Lightning Arcs
            ZStack {
                RoundedRectangle(cornerRadius: 2)
                    .fill(ColdCoffeePalette.hudBeamGradient)
                    .frame(height: 2)
                    .padding(.horizontal, 26)
                    .opacity(isSurging ? 0.95 : 0.42)

                ZStack {
                    HUDLightningArcShape()
                        .stroke(ColdCoffeePalette.violet, style: StrokeStyle(lineWidth: 5, lineCap: .round, lineJoin: .round))
                        .blur(radius: 3.5)
                        .opacity(isSurging ? (lightningPulse ? 0.95 : 0.60) : (lightningPulse ? 0.50 : 0.25))
                    HUDLightningArcShape()
                        .stroke(ColdCoffeePalette.violetGlow, style: StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round))
                        .opacity(isSurging ? 0.96 : 0.55)
                    HUDLightningArcShape()
                        .stroke(Color.white, style: StrokeStyle(lineWidth: 0.95, lineCap: .round, lineJoin: .round))
                        .opacity(isSurging ? (lightningPulse ? 1.0 : 0.55) : (lightningPulse ? 0.65 : 0.28))
                    HUDCrimsonSparkShape()
                        .stroke(ColdCoffeePalette.crimson, style: StrokeStyle(lineWidth: 1.25, lineCap: .round, lineJoin: .round))
                        .shadow(color: ColdCoffeePalette.crimson.opacity(0.85), radius: 3)
                        .opacity(isSurging ? (lightningPulse ? 0.95 : 0.35) : (lightningPulse ? 0.45 : 0.14))
                }
                .frame(height: 36)
                .offset(y: -6)
                .allowsHitTesting(false)

                HStack(spacing: 6) {
                    TopologyNodePill(title: "iOS", subtitle: "钥匙串", active: model.executionPhase == .ready, tint: ColdCoffeePalette.emerald)
                    Spacer(minLength: 0)
                    TopologyNodePill(title: "RELAY", subtitle: "HTTPS", active: model.executionPhase == .toolExec, tint: ColdCoffeePalette.cyan)
                    Spacer(minLength: 0)
                    TopologyNodePill(title: "SKILL", subtitle: "路由核", active: model.executionPhase == .thinking, tint: ColdCoffeePalette.violetGlow)
                    Spacer(minLength: 0)
                    TopologyNodePill(title: "STREAM", subtitle: "实时流", active: model.executionPhase == .streaming || model.executionPhase == .verified, tint: model.executionPhase == .verified ? ColdCoffeePalette.emerald : ColdCoffeePalette.crimson)
                }
            }
            .padding(.vertical, 8)
            .padding(.horizontal, 6)
            .background(ColdCoffeePalette.canvas.opacity(0.78))
            .overlay(RoundedRectangle(cornerRadius: 12).stroke(isSurging ? ColdCoffeePalette.violet.opacity(0.45) : ColdCoffeePalette.violet.opacity(0.20), lineWidth: 1))
            .clipShape(RoundedRectangle(cornerRadius: 12))
            .onAppear {
                let isUITest = ProcessInfo.processInfo.environment["XCTestConfigurationFilePath"] != nil
                guard !reduceMotion && !isUITest else {
                    lightningPulse = true
                    return
                }
                withAnimation(.easeInOut(duration: 1.1).repeatForever(autoreverses: true)) {
                    lightningPulse = true
                }
            }

            HStack(spacing: 7) {
                HUDMetricTile(
                    label: "ROUTE",
                    value: "\(model.provider.name) · \(model.provider.apiProtocol == .responses ? "Resp" : "Chat")"
                )
                HUDMetricTile(
                    label: "MODEL",
                    value: model.selectedModel.isEmpty ? ModelCatalog.defaultModelID : model.selectedModel
                )
                HUDMetricTile(
                    label: "SKILL",
                    value: model.activeSkillTag
                )
            }

            // Active Skills Chips with Hit Badges & Purple Pulse
            VStack(alignment: .leading, spacing: 6) {
                HStack {
                    Text("ACTIVE SKILLS · 技能透视")
                        .font(.system(size: 8.5, weight: .bold, design: .monospaced))
                        .tracking(0.8)
                        .foregroundStyle(ColdCoffeePalette.textSecondary)
                    Spacer()
                    let totalHits = model.activeSkillsTelemetry.reduce(0) { $0 + $1.hits }
                    Text("\(model.activeSkillsTelemetry.count) SKILLS · \(totalHits) HITS")
                        .font(.system(size: 8.5, weight: .bold, design: .monospaced))
                        .foregroundStyle(ColdCoffeePalette.violetGlow)
                }
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 6) {
                        ForEach(model.activeSkillsTelemetry) { item in
                            HStack(spacing: 5) {
                                Circle()
                                    .fill(item.active ? ColdCoffeePalette.violetGlow : ColdCoffeePalette.textMuted)
                                    .frame(width: 6, height: 6)
                                    .shadow(color: item.active ? ColdCoffeePalette.violetGlow : Color.clear, radius: 4)
                                Text(item.id)
                                    .font(.system(size: 9.5, weight: .semibold, design: .monospaced))
                                    .foregroundStyle(item.active ? ColdCoffeePalette.textPrimary : ColdCoffeePalette.textSecondary)
                                    .lineLimit(1)
                                Text("×\(item.hits)")
                                    .font(.system(size: 9, weight: .bold, design: .monospaced))
                                    .foregroundStyle(item.active ? ColdCoffeePalette.crimson : ColdCoffeePalette.cyan)
                                    .padding(.horizontal, 5)
                                    .padding(.vertical, 1)
                                    .background(item.active ? ColdCoffeePalette.crimsonSoft : ColdCoffeePalette.cyanSoft)
                                    .clipShape(Capsule())
                            }
                            .padding(.horizontal, 8)
                            .padding(.vertical, 4)
                            .background(item.active ? ColdCoffeePalette.violetSoft : ColdCoffeePalette.surfaceElevated)
                            .overlay(
                                Capsule()
                                    .stroke(item.active ? ColdCoffeePalette.violetGlow.opacity(0.72) : ColdCoffeePalette.violet.opacity(0.24), lineWidth: 1)
                            )
                            .clipShape(Capsule())
                        }
                    }
                }
            }
            .padding(9)
            .background(ColdCoffeePalette.canvas.opacity(0.72))
            .overlay(RoundedRectangle(cornerRadius: 11).stroke(ColdCoffeePalette.violet.opacity(0.18), lineWidth: 1))
            .clipShape(RoundedRectangle(cornerRadius: 11))

            // MCP / Tool + Shield & Reasoning Row
            HStack(spacing: 7) {
                HStack(spacing: 5) {
                    Text("MCP")
                        .font(.system(size: 8, weight: .heavy, design: .monospaced))
                        .foregroundStyle(ColdCoffeePalette.cyan)
                        .padding(.horizontal, 5)
                        .padding(.vertical, 2)
                        .background(ColdCoffeePalette.cyanSoft)
                        .clipShape(RoundedRectangle(cornerRadius: 5))
                    Text(model.activeMcpTool)
                        .font(.system(size: 9.5, weight: .semibold, design: .monospaced))
                        .foregroundStyle(ColdCoffeePalette.textPrimary)
                        .lineLimit(1)
                        .truncationMode(.tail)
                }
                .padding(.horizontal, 8)
                .padding(.vertical, 6)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(ColdCoffeePalette.surfaceElevated.opacity(0.92))
                .overlay(RoundedRectangle(cornerRadius: 10).stroke(ColdCoffeePalette.violet.opacity(0.20), lineWidth: 1))
                .clipShape(RoundedRectangle(cornerRadius: 10))

                HStack(spacing: 5) {
                    Text("SHIELD")
                        .font(.system(size: 8, weight: .heavy, design: .monospaced))
                        .foregroundStyle(ColdCoffeePalette.emerald)
                        .padding(.horizontal, 5)
                        .padding(.vertical, 2)
                        .background(ColdCoffeePalette.emeraldSoft)
                        .clipShape(RoundedRectangle(cornerRadius: 5))
                    Text(model.shieldSummary)
                        .font(.system(size: 9.5, weight: .semibold, design: .monospaced))
                        .foregroundStyle(ColdCoffeePalette.textPrimary)
                        .lineLimit(1)
                        .truncationMode(.tail)
                }
                .padding(.horizontal, 8)
                .padding(.vertical, 6)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(ColdCoffeePalette.surfaceElevated.opacity(0.92))
                .overlay(RoundedRectangle(cornerRadius: 10).stroke(ColdCoffeePalette.violet.opacity(0.20), lineWidth: 1))
                .clipShape(RoundedRectangle(cornerRadius: 10))
            }

            // Context & Cache X-Ray Segmented Bar
            VStack(alignment: .leading, spacing: 6) {
                HStack {
                    Text("CONTEXT & CACHE X-RAY")
                        .font(.system(size: 8.5, weight: .bold, design: .monospaced))
                        .tracking(0.8)
                        .foregroundStyle(ColdCoffeePalette.textSecondary)
                    Spacer()
                    Text("CACHE \(model.contextXRay.cacheHitPct)% · -85% TOK")
                        .font(.system(size: 8.5, weight: .bold, design: .monospaced))
                        .foregroundStyle(ColdCoffeePalette.emerald)
                        .padding(.horizontal, 6)
                        .padding(.vertical, 1.5)
                        .background(ColdCoffeePalette.emeraldSoft)
                        .clipShape(Capsule())
                }
                GeometryReader { geo in
                    let total = max(1, model.contextXRay.systemPct + model.contextXRay.skillPct + model.contextXRay.contextPct + model.contextXRay.outputPct)
                    let available = max(16, geo.size.width - 6)
                    HStack(spacing: 2) {
                        RoundedRectangle(cornerRadius: 3)
                            .fill(ColdCoffeePalette.violet)
                            .frame(width: available * CGFloat(model.contextXRay.systemPct) / CGFloat(total))
                        RoundedRectangle(cornerRadius: 2)
                            .fill(ColdCoffeePalette.crimson)
                            .frame(width: available * CGFloat(model.contextXRay.skillPct) / CGFloat(total))
                        RoundedRectangle(cornerRadius: 2)
                            .fill(ColdCoffeePalette.cyan)
                            .frame(width: available * CGFloat(model.contextXRay.contextPct) / CGFloat(total))
                        RoundedRectangle(cornerRadius: 3)
                            .fill(ColdCoffeePalette.emerald)
                            .frame(width: available * CGFloat(model.contextXRay.outputPct) / CGFloat(total))
                    }
                }
                .frame(height: 8)
                .clipShape(Capsule())

                HStack(spacing: 10) {
                    ContextLegendDot(label: "SYS", pct: model.contextXRay.systemPct, color: ColdCoffeePalette.violet)
                    ContextLegendDot(label: "SKILL", pct: model.contextXRay.skillPct, color: ColdCoffeePalette.crimson)
                    ContextLegendDot(label: "CTX", pct: model.contextXRay.contextPct, color: ColdCoffeePalette.cyan)
                    ContextLegendDot(label: "OUT", pct: model.contextXRay.outputPct, color: ColdCoffeePalette.emerald)
                    Spacer(minLength: 0)
                }
            }
            .padding(9)
            .background(ColdCoffeePalette.canvas.opacity(0.72))
            .overlay(RoundedRectangle(cornerRadius: 11).stroke(ColdCoffeePalette.violet.opacity(0.18), lineWidth: 1))
            .clipShape(RoundedRectangle(cornerRadius: 11))

            HStack(spacing: 10) {
                Text(model.hudTraceNote)
                    .font(.system(size: 10, design: .monospaced))
                    .foregroundStyle(ColdCoffeePalette.textSecondary)
                    .lineLimit(1)
                    .truncationMode(.tail)
                Spacer(minLength: 4)
                HStack(alignment: .bottom, spacing: 2.5) {
                    ForEach(Array(model.hudSparkline.enumerated()), id: \.offset) { _, level in
                        RoundedRectangle(cornerRadius: 1.5)
                            .fill(ColdCoffeePalette.sparkGradient)
                            .frame(width: 3.5, height: max(4, CGFloat(level) * 18))
                    }
                }
                .frame(height: 18, alignment: .bottom)
            }
            .padding(.top, 4)
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .obsidianGlassCard(
            fill: Color(red: 0.055, green: 0.043, blue: 0.094).opacity(0.92),
            border: ColdCoffeePalette.violet.opacity(0.30),
            cornerRadius: 18
        )
    }
}

private struct TopologyNodePill: View {
    let title: String
    let subtitle: String
    let active: Bool
    let tint: Color

    var body: some View {
        VStack(spacing: 3) {
            Text(title)
                .font(.system(size: 9, weight: .bold, design: .monospaced))
                .foregroundStyle(active ? ColdCoffeePalette.textPrimary : ColdCoffeePalette.textSecondary)
                .padding(.horizontal, 8)
                .padding(.vertical, 5)
                .background(active ? tint.opacity(0.22) : ColdCoffeePalette.surfaceElevated)
                .overlay(
                    RoundedRectangle(cornerRadius: 8)
                        .stroke(active ? tint : ColdCoffeePalette.violet.opacity(0.28), lineWidth: active ? 1.4 : 1)
                )
                .clipShape(RoundedRectangle(cornerRadius: 8))
            Text(subtitle)
                .font(.system(size: 8.5))
                .foregroundStyle(ColdCoffeePalette.textMuted)
        }
    }
}

private struct RelayLinkageStrip: View {
    @EnvironmentObject private var model: AppModel

    private var official: Bool { model.isOfficialColdCoffeeRelay }

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 6) {
                Circle()
                    .fill(official ? ColdCoffeePalette.violetGlow : ColdCoffeePalette.cyan)
                    .frame(width: 7, height: 7)
                    .shadow(color: official ? ColdCoffeePalette.violet : ColdCoffeePalette.cyan, radius: 5)
                Text(official ? "COLDCOFFEE RELAY LINKED" : "COMPATIBLE RELAY")
                    .font(.system(size: 8.5, weight: .heavy, design: .monospaced))
                    .foregroundStyle(official ? Color.white : ColdCoffeePalette.cyan)
                    .padding(.horizontal, 7)
                    .padding(.vertical, 2.5)
                    .background(
                        official
                            ? AnyShapeStyle(ColdCoffeePalette.accentGradient)
                            : AnyShapeStyle(ColdCoffeePalette.cyanSoft)
                    )
                    .clipShape(Capsule())
                Text(model.relayHostLabel)
                    .font(.system(size: 9.5, weight: .semibold, design: .monospaced))
                    .foregroundStyle(ColdCoffeePalette.violetGlow)
                    .lineLimit(1)
                    .truncationMode(.middle)
                Spacer(minLength: 4)
                Text(model.relayRttMs.map { "RTT \($0)ms" } ?? "RTT --ms")
                    .font(.system(size: 9.5, weight: .bold, design: .monospaced))
                    .foregroundStyle(ColdCoffeePalette.cyan)
                    .padding(.horizontal, 6)
                    .padding(.vertical, 2)
                    .background(ColdCoffeePalette.cyanSoft)
                    .clipShape(RoundedRectangle(cornerRadius: 6))
            }
            HStack(spacing: 6) {
                Text(official ? "云端工作流 × 本机协同 · -85.8% TOK" : "标准 OpenAI 兼容通道 · 本机加密")
                    .font(.system(size: 9, design: .monospaced))
                    .foregroundStyle(ColdCoffeePalette.textSecondary)
                    .lineLimit(1)
                    .truncationMode(.tail)
                Spacer(minLength: 4)
                Text(model.relayTierLabel)
                    .font(.system(size: 9, weight: .bold, design: .monospaced))
                    .foregroundStyle(ColdCoffeePalette.crimson)
                    .padding(.horizontal, 7)
                    .padding(.vertical, 2)
                    .background(ColdCoffeePalette.crimsonSoft)
                    .overlay(RoundedRectangle(cornerRadius: 6).stroke(ColdCoffeePalette.crimson.opacity(0.42), lineWidth: 1))
                    .clipShape(RoundedRectangle(cornerRadius: 6))
            }
        }
        .padding(.horizontal, 10)
        .padding(.vertical, 8)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(
            official
                ? AnyShapeStyle(
                    LinearGradient(
                        colors: [
                            ColdCoffeePalette.violet.opacity(0.18),
                            ColdCoffeePalette.surfaceElevated.opacity(0.94),
                            ColdCoffeePalette.crimson.opacity(0.14),
                        ],
                        startPoint: .topLeading,
                        endPoint: .bottomTrailing
                    )
                )
                : AnyShapeStyle(ColdCoffeePalette.surfaceElevated.opacity(0.92))
        )
        .overlay(
            RoundedRectangle(cornerRadius: 12)
                .stroke(official ? ColdCoffeePalette.violetGlow.opacity(0.38) : ColdCoffeePalette.cyan.opacity(0.28), lineWidth: 1)
        )
        .clipShape(RoundedRectangle(cornerRadius: 12))
    }
}

private struct ContextLegendDot: View {
    let label: String
    let pct: Int
    let color: Color

    var body: some View {
        HStack(spacing: 4) {
            RoundedRectangle(cornerRadius: 2)
                .fill(color)
                .frame(width: 6, height: 6)
            Text("\(label) \(pct)%")
                .font(.system(size: 8.5, weight: .semibold, design: .monospaced))
                .foregroundStyle(ColdCoffeePalette.textSecondary)
        }
    }
}

private struct HUDMetricTile: View {
    let label: String
    let value: String

    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(label)
                .font(.system(size: 8.5, weight: .bold, design: .monospaced))
                .foregroundStyle(ColdCoffeePalette.textMuted)
            Text(value)
                .font(.system(size: 10.5, weight: .semibold, design: .monospaced))
                .foregroundStyle(ColdCoffeePalette.textPrimary)
                .lineLimit(1)
                .truncationMode(.middle)
        }
        .padding(.horizontal, 8)
        .padding(.vertical, 7)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(ColdCoffeePalette.surfaceElevated.opacity(0.9))
        .overlay(RoundedRectangle(cornerRadius: 10).stroke(ColdCoffeePalette.violet.opacity(0.18), lineWidth: 1))
        .clipShape(RoundedRectangle(cornerRadius: 10))
    }
}

private struct CompactExecutionHUDStrip: View {
    @EnvironmentObject private var model: AppModel
    let skillOverride: String?

    private var phaseColor: Color { ColdCoffeePalette.phaseColor(for: model.executionPhase) }
    private var phaseFill: Color { ColdCoffeePalette.phaseFill(for: model.executionPhase) }
    private var displayedSkill: String {
        if model.isBusy || model.workBusy || model.isDemoHudRunning {
            return model.activeSkillTag
        }
        return skillOverride ?? model.activeSkillTag
    }

    var body: some View {
        HStack(spacing: 6) {
            HStack(spacing: 4) {
                Circle()
                    .fill(phaseColor)
                    .frame(width: 6, height: 6)
                Text(model.executionPhase.rawValue)
                    .font(.system(size: 9, weight: .bold, design: .monospaced))
            }
            .foregroundStyle(phaseColor)
            .padding(.horizontal, 7)
            .padding(.vertical, 3)
            .background(phaseFill)
            .overlay(Capsule().stroke(phaseColor.opacity(0.45), lineWidth: 1))
            .clipShape(Capsule())

            Text(displayedSkill)
                .font(.system(size: 9.5, weight: .semibold, design: .monospaced))
                .foregroundStyle(ColdCoffeePalette.violetGlow)
                .lineLimit(1)
                .padding(.horizontal, 7)
                .padding(.vertical, 3)
                .background(ColdCoffeePalette.violetSoft)
                .clipShape(RoundedRectangle(cornerRadius: 6))

            Text(model.selectedModel.isEmpty ? "待选模型" : model.selectedModel)
                .font(.system(size: 9.5, design: .monospaced))
                .foregroundStyle(ColdCoffeePalette.textSecondary)
                .lineLimit(1)
                .truncationMode(.middle)
                .frame(maxWidth: .infinity, alignment: .leading)

            Text(String(format: "%.1f tok/s", model.tokensPerSecond))
                .font(.system(size: 9.5, weight: .bold, design: .monospaced))
                .foregroundStyle(ColdCoffeePalette.cyan)
        }
        .padding(.horizontal, 10)
        .padding(.vertical, 7)
        .background(Color(red: 0.055, green: 0.043, blue: 0.094).opacity(0.92))
        .overlay(alignment: .top) {
            Rectangle()
                .fill(ColdCoffeePalette.hudBeamGradient)
                .frame(height: 1)
                .padding(.horizontal, 12)
                .opacity(0.72)
        }
        .overlay(RoundedRectangle(cornerRadius: 12).stroke(ColdCoffeePalette.glassBorder, lineWidth: 1))
        .clipShape(RoundedRectangle(cornerRadius: 12))
    }
}

// MARK: - Chat View

struct ChatView: View {
    @EnvironmentObject private var model: AppModel
    @State private var photosItem: PhotosPickerItem?
    @State private var showingPhotoPicker = false
    @State private var showingFileImporter = false
    @State private var showingManualModel = false
    @State private var manualModelId = ""

    var body: some View {
        NavigationStack {
            ZStack {
                ObsidianBackdrop()
                VStack(spacing: 0) {
                    HStack(spacing: 12) {
                        Image("BrandPortrait")
                            .resizable()
                            .scaledToFill()
                            .frame(width: 32, height: 32)
                            .clipShape(RoundedRectangle(cornerRadius: 9))
                            .overlay(RoundedRectangle(cornerRadius: 9).stroke(ColdCoffeePalette.violet.opacity(0.45), lineWidth: 1))
                            .accessibilityHidden(true)
                        Text("冷咖啡 · 对话")
                            .font(.title3.bold())
                            .foregroundStyle(ColdCoffeePalette.textPrimary)
                        Spacer()
                        Menu {
                            ForEach(ModelCatalog.catalogFamilies, id: \.self) { family in
                                let ids = model.models.filter { ModelCatalog.family(for: $0) == family }
                                if ids.isEmpty && ModelCatalog.featured.contains(family) {
                                    Button("\(family) · \(model.models.isEmpty ? "等待服务商目录" : "服务商未列出")") {}
                                        .disabled(true)
                                } else {
                                    ForEach(ids, id: \.self) { id in
                                        Button("\(family) · \(id)") { model.selectModel(id) }
                                    }
                                }
                            }
                            Divider()
                            if !model.selectedModel.isEmpty && !model.models.contains(model.selectedModel) {
                                Button("当前使用 · \(model.selectedModel)") {}
                                    .disabled(true)
                            }
                            ForEach(model.models.filter { ModelCatalog.family(for: $0) == nil }, id: \.self) { id in
                                Button(id) { model.selectModel(id) }
                            }
                            Button("手动填写模型 ID") {
                                manualModelId = model.selectedModel
                                showingManualModel = true
                            }
                            Button("重新读取模型") { model.loadModels() }
                            Button("清空会话", role: .destructive) { model.clearHistory() }
                        } label: {
                            Label(model.selectedModel.isEmpty ? "选择模型" : model.selectedModel, systemImage: "slider.horizontal.3")
                                .lineLimit(1)
                                .padding(.horizontal, 10)
                                .padding(.vertical, 6)
                                .background(ColdCoffeePalette.violetSoft)
                                .overlay(Capsule().stroke(ColdCoffeePalette.violet.opacity(0.35), lineWidth: 1))
                                .clipShape(Capsule())
                        }
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(ColdCoffeePalette.violetGlow)
                        .alert("手动填写模型 ID", isPresented: $showingManualModel) {
                            TextField("例如 gpt-6.3-astra（填服务商实际支持的模型 ID）", text: $manualModelId)
                            Button("使用此模型") { model.selectModel(manualModelId, manuallyEntered: true) }
                            Button("取消", role: .cancel) {}
                        } message: {
                            Text("手动填写时使用你输入的完整 ID。选择目录中的模型时，使用服务商返回的原始 ID。")
                        }
                    }
                    .padding(.horizontal, 16)
                    .padding(.vertical, 12)
                    .background(ColdCoffeePalette.surfaceElevated.opacity(0.95))
                    .overlay(alignment: .bottom) {
                        Rectangle()
                            .fill(ColdCoffeePalette.glassBorder)
                            .frame(height: 1)
                    }

                    CompactExecutionHUDStrip(skillOverride: "CHAT-STREAM")
                        .padding(.horizontal, 14)
                        .padding(.top, 10)

                    ScrollViewReader { proxy in
                        ScrollView {
                            LazyVStack(alignment: .leading, spacing: 14) {
                                if model.messages.isEmpty {
                                    EmptyChat()
                                } else {
                                    ForEach(model.messages) { message in
                                        MessageBubble(message: message)
                                            .id(message.id)
                                    }
                                }
                            }
                            .padding(16)
                        }
                        .onChange(of: model.messages.count) { _ in
                            if let last = model.messages.last { withAnimation { proxy.scrollTo(last.id, anchor: .bottom) } }
                        }
                    }

                    if model.isReadingAttachment || model.pickedAttachment != nil || model.pickedFileOriginal != nil {
                        HStack {
                            if model.isReadingAttachment {
                                ProgressView()
                                    .tint(ColdCoffeePalette.violetGlow)
                                Text("正在读取附件…")
                                    .foregroundStyle(ColdCoffeePalette.textPrimary)
                            } else if let attachment = model.pickedAttachment {
                                Image(systemName: attachment.isImage ? "photo.fill" : "paperclip")
                                    .foregroundStyle(ColdCoffeePalette.violetGlow)
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(attachment.name)
                                        .foregroundStyle(ColdCoffeePalette.textPrimary)
                                        .lineLimit(1)
                                        .accessibilityIdentifier("chat-attachment-name")
                                    Text("用于提问")
                                        .font(.caption)
                                        .foregroundStyle(ColdCoffeePalette.textSecondary)
                                }
                            } else if let file = model.pickedFileOriginal {
                                Image(systemName: "paperclip")
                                    .foregroundStyle(ColdCoffeePalette.cyan)
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(file.name)
                                        .foregroundStyle(ColdCoffeePalette.textPrimary)
                                        .lineLimit(1)
                                        .accessibilityIdentifier("chat-attachment-name")
                                    Text(ByteCountFormatter.string(fromByteCount: file.byteCount, countStyle: .binary))
                                        .font(.caption)
                                        .foregroundStyle(ColdCoffeePalette.textSecondary)
                                    if model.isUploadingFile {
                                        ProgressView(value: model.uploadProgress)
                                            .tint(ColdCoffeePalette.cyan)
                                    }
                                }
                            }
                            Spacer()
                            if model.pickedFileOriginal != nil && !model.isUploadingFile && !model.isReadingAttachment {
                                Button("重试上传") { model.uploadPickedFile() }
                                    .font(.footnote.weight(.semibold))
                                    .foregroundStyle(ColdCoffeePalette.violetGlow)
                                    .padding(.vertical, 8)
                                    .accessibilityIdentifier("chat-upload-retry")
                                    .disabled(model.isBusy || model.isReadingAttachment)
                            }
                            Button("移除") { model.clearAttachment() }
                                .foregroundStyle(ColdCoffeePalette.crimson)
                                .disabled(model.isUploadingFile)
                        }
                        .padding(.horizontal, 16)
                        .padding(.vertical, 9)
                        .background(ColdCoffeePalette.surfaceDeep)
                        .overlay(alignment: .top) {
                            Rectangle().fill(ColdCoffeePalette.glassBorder).frame(height: 1)
                        }
                    }

                    VStack(alignment: .leading, spacing: 7) {
                        if let label = model.fileContextLabel {
                            HStack {
                                Label(label, systemImage: "paperclip")
                                    .font(.footnote)
                                    .foregroundStyle(ColdCoffeePalette.textPrimary)
                                    .lineLimit(2)
                                    .accessibilityIdentifier("chat-file-context")
                                Spacer(minLength: 4)
                                Button("取消引用") { model.cancelFileReference() }
                                    .font(.footnote.weight(.semibold))
                                    .foregroundStyle(ColdCoffeePalette.crimson)
                                    .frame(minHeight: 44)
                                    .accessibilityIdentifier("chat-cancel-file-reference")
                            }
                            .padding(.horizontal, 10)
                            .background(ColdCoffeePalette.violetSoft, in: RoundedRectangle(cornerRadius: 10))
                            .overlay(RoundedRectangle(cornerRadius: 10).stroke(ColdCoffeePalette.glassBorder, lineWidth: 1))
                        }
                        if let feedback = model.attachmentFeedback {
                            Text(feedback)
                                .font(.footnote)
                                .foregroundStyle(ColdCoffeePalette.textSecondary)
                                .accessibilityIdentifier("chat-attachment-feedback")
                        }
                        HStack(spacing: 9) {
                            Button {
                                showingFileImporter = true
                            } label: {
                                Label("上传文件", systemImage: "paperclip")
                                    .font(.subheadline.weight(.semibold))
                                    .foregroundStyle(ColdCoffeePalette.violetGlow)
                                    .padding(.horizontal, 12)
                                    .frame(minHeight: 44)
                                    .background(ColdCoffeePalette.violetSoft, in: RoundedRectangle(cornerRadius: 11))
                                    .overlay(RoundedRectangle(cornerRadius: 11).stroke(ColdCoffeePalette.glassBorder, lineWidth: 1))
                            }
                            .buttonStyle(.plain)
                            .accessibilityLabel("上传文件")
                            .accessibilityHint("打开系统文件选择器，选中文件后立即上传")
                            .accessibilityIdentifier("chat-choose-file")

                            Button {
                                showingPhotoPicker = true
                            } label: {
                                Label("照片提问", systemImage: "photo")
                                    .font(.subheadline)
                                    .foregroundStyle(ColdCoffeePalette.textSecondary)
                                    .padding(.horizontal, 10)
                                    .frame(minHeight: 44)
                            }
                            .buttonStyle(.plain)
                            .accessibilityIdentifier("chat-choose-photo")
                            Spacer(minLength: 0)
                        }
                        .disabled(model.isBusy || model.isReadingAttachment)

                        Text("选中文件即上传；成功后可直接提问，草稿不会自动发送。")
                            .font(.caption2)
                            .foregroundStyle(ColdCoffeePalette.textMuted)

                        HStack(alignment: .bottom, spacing: 10) {
                            TextField("输入消息…", text: $model.chatDraft, axis: .vertical)
                                .padding(.horizontal, 12)
                                .padding(.vertical, 10)
                                .background(ColdCoffeePalette.surfaceDeep)
                                .foregroundStyle(ColdCoffeePalette.textPrimary)
                                .overlay(RoundedRectangle(cornerRadius: 13).stroke(ColdCoffeePalette.glassBorder, lineWidth: 1))
                                .clipShape(RoundedRectangle(cornerRadius: 13))
                                .lineLimit(1...5)
                                .accessibilityIdentifier("chat-draft")
                            Button {
                                if model.isBusy { model.stop() } else { model.sendDraft() }
                            } label: {
                                Image(systemName: model.isBusy ? "stop.fill" : "arrow.up")
                                    .frame(width: 40, height: 40)
                            }
                            .buttonStyle(PrimaryIconButtonStyle(isStop: model.isBusy))
                            .accessibilityLabel(model.isUploadingFile ? "暂停上传" : (model.isBusy ? "停止生成" : "发送消息"))
                            .accessibilityIdentifier("chat-send")
                        }
                    }
                    .padding(14)
                    .background(ColdCoffeePalette.surfaceElevated.opacity(0.96))
                    .overlay(alignment: .top) {
                        Rectangle().fill(ColdCoffeePalette.glassBorder).frame(height: 1)
                    }
                }
            }
            .photosPicker(isPresented: $showingPhotoPicker, selection: $photosItem, matching: .images,
                          preferredItemEncoding: .compatible)
            .onChange(of: photosItem) { item in
                guard let item else { return }
                photosItem = nil
                Task { await model.setImage(item) }
            }
            .fileImporter(isPresented: $showingFileImporter, allowedContentTypes: [.item]) { result in
                switch result {
                case .success(let url):
                    Task { await model.setFile(url) }
                case .failure(let error):
                    if (error as? CocoaError)?.code != .userCancelled {
                        model.errorMessage = "暂时无法打开文件，请重新选择"
                    }
                }
            }
        }
    }
}

// MARK: - Community View

struct CommunityView: View {
    var body: some View {
        NavigationStack {
            ZStack {
                ObsidianBackdrop()
                ScrollView {
                    VStack(alignment: .leading, spacing: 16) {
                        Header(title: "冷咖啡 · 社区", subtitle: "中转开通、售后与定制服务")
                        Text("加入冷咖啡社群")
                            .font(.system(size: 27, weight: .bold, design: .rounded))
                            .foregroundStyle(ColdCoffeePalette.textPrimary)
                        Text("开通中转、手机接入和服务咨询都在这里。")
                            .foregroundStyle(ColdCoffeePalette.textSecondary)

                        Card {
                            Text("QQ 四群")
                                .font(.headline)
                                .foregroundStyle(ColdCoffeePalette.textPrimary)
                            LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 10) {
                                ForEach(Array(PublicServices.groups.enumerated()), id: \.offset) { _, group in
                                    VStack(alignment: .leading, spacing: 4) {
                                        Text(group.name)
                                            .font(.caption.weight(.semibold))
                                            .foregroundStyle(ColdCoffeePalette.textSecondary)
                                        Text(group.number)
                                            .font(.system(.subheadline, design: .monospaced).bold())
                                            .foregroundStyle(ColdCoffeePalette.cyan)
                                    }
                                    .padding(10)
                                    .frame(maxWidth: .infinity, alignment: .leading)
                                    .background(ColdCoffeePalette.surfaceDeep)
                                    .overlay(RoundedRectangle(cornerRadius: 12).stroke(ColdCoffeePalette.glassBorder, lineWidth: 1))
                                    .clipShape(RoundedRectangle(cornerRadius: 12))
                                }
                            }
                        }

                        Card(background: ColdCoffeePalette.surfaceElevated, border: ColdCoffeePalette.violet.opacity(0.36)) {
                            Text("Telegram")
                                .font(.headline)
                                .foregroundStyle(ColdCoffeePalette.violetGlow)
                            Link("聊天群  ·  t.me/coolcoffeeai", destination: PublicServices.telegram)
                                .font(.subheadline.weight(.medium))
                                .foregroundStyle(ColdCoffeePalette.textPrimary)
                            Link("频道    ·  t.me/chachachalkf", destination: PublicServices.channel)
                                .font(.subheadline.weight(.medium))
                                .foregroundStyle(ColdCoffeePalette.textPrimary)
                        }

                        Card(background: ColdCoffeePalette.crimsonSoft, border: ColdCoffeePalette.crimson.opacity(0.42)) {
                            Text("收费服务")
                                .font(.headline)
                                .foregroundStyle(ColdCoffeePalette.crimson)
                            Text("冷咖啡付费 API 中转\n闭源本机工作流 · 定制开发")
                                .font(.subheadline.weight(.semibold))
                                .foregroundStyle(ColdCoffeePalette.textPrimary)
                            Text("进 QQ 群私聊管理，沟通方案与报价")
                                .font(.footnote)
                                .foregroundStyle(ColdCoffeePalette.textSecondary)
                        }

                        Card {
                            Text("微信入口")
                                .font(.headline)
                                .foregroundStyle(ColdCoffeePalette.emerald)
                            Text("通过 QQ 群联系管理获取最新入口")
                                .font(.footnote)
                                .foregroundStyle(ColdCoffeePalette.textSecondary)
                        }
                    }
                    .padding(20)
                }
            }
        }
    }
}

// MARK: - Research Workbench View

struct WorkView: View {
    @EnvironmentObject private var model: AppModel
    @State private var showingFileImporter = false

    var body: some View {
        NavigationStack {
            ZStack {
                ObsidianBackdrop()
                ScrollView {
                    VStack(alignment: .leading, spacing: 16) {
                        Header(title: "冷咖啡 · 工作台", subtitle: "手机也能提交可追溯的研究任务")

                        CompactExecutionHUDStrip(skillOverride: model.workMode.skillCode)

                        Text("选择一个工作流")
                            .font(.system(size: 27, weight: .bold, design: .rounded))
                            .foregroundStyle(ColdCoffeePalette.textPrimary)
                        Text("连接你的中转后，手机可以提交目标、接口、日志、样本文件和报告要求，流式查看结构化结果；桌面端继续负责本机工具和文件落地。")
                            .foregroundStyle(ColdCoffeePalette.textSecondary)

                        LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 10) {
                            ForEach(AppModel.WorkMode.allCases) { mode in
                                let selected = model.workMode == mode
                                Button {
                                    model.workMode = mode
                                    if !model.isBusy && !model.workBusy && !model.isDemoHudRunning {
                                        model.activeSkillTag = mode.skillCode
                                    }
                                } label: {
                                    VStack(alignment: .leading, spacing: 6) {
                                        HStack {
                                            Image(systemName: mode.icon)
                                                .font(.title3.weight(.semibold))
                                                .foregroundStyle(selected ? ColdCoffeePalette.crimson : ColdCoffeePalette.violetGlow)
                                            Spacer()
                                            Text(mode.skillCode)
                                                .font(.system(size: 8.5, weight: .bold, design: .monospaced))
                                                .foregroundStyle(selected ? ColdCoffeePalette.textPrimary : ColdCoffeePalette.textMuted)
                                        }
                                        Text(mode.title)
                                            .font(.subheadline.weight(.bold))
                                            .foregroundStyle(ColdCoffeePalette.textPrimary)
                                            .lineLimit(1)
                                        Text(mode.summary)
                                            .font(.caption2)
                                            .foregroundStyle(ColdCoffeePalette.textSecondary)
                                            .lineLimit(2)
                                    }
                                    .frame(maxWidth: .infinity, minHeight: 86, alignment: .leading)
                                    .padding(12)
                                    .background(selected ? ColdCoffeePalette.violetSoft : ColdCoffeePalette.glassCard)
                                    .overlay(
                                        RoundedRectangle(cornerRadius: 16)
                                            .stroke(selected ? ColdCoffeePalette.crimson : ColdCoffeePalette.glassBorder, lineWidth: selected ? 1.8 : 1)
                                    )
                                    .clipShape(RoundedRectangle(cornerRadius: 16))
                                }
                                .buttonStyle(.plain)
                            }
                        }

                        HStack {
                            Label(model.workMode.title, systemImage: model.workMode.icon)
                                .font(.headline)
                                .foregroundStyle(ColdCoffeePalette.textPrimary)
                            Spacer()
                            Button("填入任务模板") { model.applyWorkStarter() }
                                .font(.subheadline.weight(.semibold))
                                .foregroundStyle(ColdCoffeePalette.violetGlow)
                        }

                        Card {
                            TextField("TARGET / 文件名", text: $model.workTarget)
                                .textInputAutocapitalization(.never)
                                .autocorrectionDisabled()
                                .foregroundStyle(ColdCoffeePalette.textPrimary)
                            Divider().overlay(ColdCoffeePalette.glassBorder)
                            TextField("HOST / 接口地址（可选）", text: $model.workHost)
                                .textInputAutocapitalization(.never)
                                .keyboardType(.URL)
                                .autocorrectionDisabled()
                                .foregroundStyle(ColdCoffeePalette.textPrimary)
                            Divider().overlay(ColdCoffeePalette.glassBorder)
                            TextField("希望得到的产出（可选）", text: $model.workObjective)
                                .foregroundStyle(ColdCoffeePalette.textPrimary)
                        }

                        TextEditor(text: $model.workInput)
                            .scrollContentBackground(.hidden)
                            .foregroundStyle(ColdCoffeePalette.textPrimary)
                            .frame(minHeight: 165)
                            .padding(8)
                            .background(ColdCoffeePalette.surfaceDeep)
                            .overlay(RoundedRectangle(cornerRadius: 16).stroke(ColdCoffeePalette.glassBorder, lineWidth: 1))
                            .clipShape(RoundedRectangle(cornerRadius: 16))
                            .overlay(alignment: .topLeading) {
                                if model.workInput.isEmpty {
                                    Text("写入 TARGET、HOST、样本路径、接口、日志或希望得到的报告格式…")
                                        .foregroundStyle(ColdCoffeePalette.textMuted)
                                        .padding(.horizontal, 14)
                                        .padding(.vertical, 16)
                                        .allowsHitTesting(false)
                                }
                            }

                        HStack(spacing: 10) {
                            Button {
                                showingFileImporter = true
                            } label: {
                                Label(model.workFileName.isEmpty ? "添加样本 / 日志" : "更换附件", systemImage: "paperclip")
                                    .font(.subheadline.weight(.semibold))
                                    .foregroundStyle(ColdCoffeePalette.violetGlow)
                                    .padding(.horizontal, 12)
                                    .padding(.vertical, 9)
                                    .background(ColdCoffeePalette.violetSoft)
                                    .overlay(RoundedRectangle(cornerRadius: 11).stroke(ColdCoffeePalette.glassBorder, lineWidth: 1))
                                    .clipShape(RoundedRectangle(cornerRadius: 11))
                            }
                            .buttonStyle(.plain)

                            if !model.workFileName.isEmpty {
                                Text(model.workFileName)
                                    .font(.caption)
                                    .foregroundStyle(ColdCoffeePalette.textSecondary)
                                    .lineLimit(1)
                                    .truncationMode(.middle)
                                Button {
                                    model.removeWorkFile()
                                } label: {
                                    Image(systemName: "xmark.circle.fill")
                                }
                                .foregroundStyle(ColdCoffeePalette.crimson)
                            }
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)

                        Text("文件会先在手机端生成名称、大小和 SHA-256（单个文件不超过 64 MB）；文本类文件会附带有限预览，二进制样本交给桌面端继续落地分析。")
                            .font(.caption)
                            .foregroundStyle(ColdCoffeePalette.textMuted)

                        HStack(spacing: 10) {
                            Button {
                                if model.workBusy { model.stopWork() } else { model.runWork() }
                            } label: {
                                Label(model.workBusy ? "停止任务" : "提交任务", systemImage: model.workBusy ? "stop.fill" : "bolt.fill")
                                    .frame(maxWidth: .infinity)
                            }
                            .buttonStyle(PrimaryButtonStyle())

                            if !model.workOutput.isEmpty {
                                Button {
                                    model.copyWorkOutput()
                                } label: {
                                    Image(systemName: "doc.on.doc")
                                        .foregroundStyle(ColdCoffeePalette.violetGlow)
                                        .frame(width: 44, height: 44)
                                        .background(ColdCoffeePalette.surfaceDeep)
                                        .overlay(RoundedRectangle(cornerRadius: 12).stroke(ColdCoffeePalette.glassBorder, lineWidth: 1))
                                        .clipShape(RoundedRectangle(cornerRadius: 12))
                                }
                                .buttonStyle(.plain)

                                ShareLink(item: model.workOutput) {
                                    Image(systemName: "square.and.arrow.up")
                                        .foregroundStyle(ColdCoffeePalette.crimson)
                                        .frame(width: 44, height: 44)
                                        .background(ColdCoffeePalette.surfaceDeep)
                                        .overlay(RoundedRectangle(cornerRadius: 12).stroke(ColdCoffeePalette.glassBorder, lineWidth: 1))
                                        .clipShape(RoundedRectangle(cornerRadius: 12))
                                }
                            }
                        }

                        if !model.workOutput.isEmpty {
                            Card(background: Color(red: 0.043, green: 0.035, blue: 0.078), border: ColdCoffeePalette.violet.opacity(0.36)) {
                                HStack {
                                    Text("\(model.workMode.title) · 流式结果")
                                        .font(.headline)
                                        .foregroundStyle(ColdCoffeePalette.textPrimary)
                                    Spacer()
                                    Text(model.status)
                                        .font(.system(.caption, design: .monospaced))
                                        .foregroundStyle(ColdCoffeePalette.cyan)
                                }
                                Text(model.workOutput)
                                    .font(.system(.callout, design: .monospaced))
                                    .foregroundStyle(ColdCoffeePalette.textPrimary.opacity(0.95))
                                    .textSelection(.enabled)
                                HStack(spacing: 14) {
                                    Button("保存到本机") { model.saveWorkOutput() }
                                    Button("重新载入") { model.restoreSavedWork() }
                                    Button("清空") { model.clearWork() }
                                }
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(ColdCoffeePalette.violetGlow)
                            }
                        } else {
                            Card {
                                Text("工作台入口")
                                    .font(.headline)
                                    .foregroundStyle(ColdCoffeePalette.textPrimary)
                                Text(model.workMode.summary)
                                    .font(.subheadline)
                                    .foregroundStyle(ColdCoffeePalette.violetGlow)
                                Text("输入结构化字段后提交，结果会流式回到本机，可复制、保存或分享；Key 和会话资料不会写入公开仓库。")
                                    .font(.footnote)
                                    .foregroundStyle(ColdCoffeePalette.textSecondary)
                            }
                        }
                    }
                    .padding(20)
                }
            }
            .fileImporter(
                isPresented: $showingFileImporter,
                allowedContentTypes: [.data, .item, .text, .image, .archive],
                allowsMultipleSelection: false
            ) { result in
                switch result {
                case .success(let urls):
                    if let url = urls.first { model.importWorkFile(url: url) }
                case .failure(let error):
                    model.errorMessage = "选择文件失败：\(error.localizedDescription)"
                }
            }
        }
    }
}

// MARK: - Provider Settings Sheet

struct ProviderSheet: View {
    @EnvironmentObject private var model: AppModel
    @Environment(\.dismiss) private var dismiss
    @State private var name = ""
    @State private var baseURL = ""
    @State private var providerError: String?

    var body: some View {
        NavigationStack {
            Form {
                Section("当前服务") {
                    Text(model.provider.name)
                        .foregroundStyle(ColdCoffeePalette.textPrimary)
                    Text(model.provider.baseURL)
                        .font(.system(.footnote, design: .monospaced))
                        .foregroundStyle(ColdCoffeePalette.cyan)
                    SecureField("自己的 API Key", text: $model.apiKey)
                    Button("保存 Key") {
                        if !model.saveKey() {
                            providerError = model.errorMessage
                            model.errorMessage = nil
                        }
                    }
                    .foregroundStyle(ColdCoffeePalette.violetGlow)
                }
                Section("添加其他 OpenAI 兼容中转") {
                    TextField("名称（可选）", text: $name)
                    TextField("Base URL，例如 https://example.com/v1", text: $baseURL)
                        .textInputAutocapitalization(.never)
                        .keyboardType(.URL)
                    Button("保存并切换") {
                        if model.addProvider(name: name, baseURL: baseURL) { dismiss() }
                        else {
                            providerError = model.errorMessage
                            model.errorMessage = nil
                        }
                    }
                    .foregroundStyle(ColdCoffeePalette.crimson)
                }
                Section {
                    Picker("接口协议", selection: Binding(get: { model.provider.apiProtocol }, set: { model.setChatProtocol($0) })) {
                        Text("Chat Completions").tag(APIProtocol.chat)
                        Text("Responses").tag(APIProtocol.responses)
                    }
                } footer: {
                    Text("只选择当前中转和模型支持的协议。附件类型限制由服务商决定。")
                }
            }
            .scrollContentBackground(.hidden)
            .background(ColdCoffeePalette.canvas)
            .preferredColorScheme(.dark)
            .tint(ColdCoffeePalette.violet)
            .navigationTitle("接入设置")
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("完成") { dismiss() } } }
            .alert("需要处理", isPresented: Binding(get: { providerError != nil }, set: { if !$0 { providerError = nil } })) {
                Button("知道了") { providerError = nil }
            } message: {
                Text(providerError ?? "")
            }
        }
    }
}

// MARK: - Shared Obsidian UI Components

private struct Header: View {
    let title: String
    let subtitle: String
    var body: some View {
        HStack {
            VStack(alignment: .leading, spacing: 4) {
                Text(title)
                    .font(.title2.bold())
                    .foregroundStyle(ColdCoffeePalette.textPrimary)
                Text(subtitle)
                    .font(.system(.caption, design: .monospaced))
                    .foregroundStyle(ColdCoffeePalette.violetGlow)
            }
            Spacer()
            Image("BrandPortrait")
                .resizable()
                .scaledToFill()
                .frame(width: 46, height: 46)
                .clipShape(Circle())
                .overlay(Circle().stroke(ColdCoffeePalette.violet.opacity(0.55), lineWidth: 1.5))
                .shadow(color: ColdCoffeePalette.violet.opacity(0.32), radius: 10)
                .accessibilityHidden(true)
        }
    }
}

private struct ProviderCard: View {
    let provider: Provider
    let connected: Bool
    let action: () -> Void
    var body: some View {
        Card {
            HStack(alignment: .top, spacing: 11) {
                Text("冷")
                    .font(.title3.bold())
                    .foregroundStyle(.white)
                    .frame(width: 36, height: 36)
                    .background(ColdCoffeePalette.accentGradient)
                    .clipShape(RoundedRectangle(cornerRadius: 11))
                    .shadow(color: ColdCoffeePalette.violet.opacity(0.35), radius: 8)
                VStack(alignment: .leading, spacing: 4) {
                    Text(provider.name)
                        .font(.headline)
                        .foregroundStyle(ColdCoffeePalette.textPrimary)
                    Text(provider.baseURL)
                        .font(.system(.footnote, design: .monospaced))
                        .foregroundStyle(ColdCoffeePalette.cyan)
                    Text("自己的 Key 只保存在本机 Keychain。")
                        .font(.caption)
                        .foregroundStyle(ColdCoffeePalette.textSecondary)
                }
                Spacer()
                Text(connected ? "已配置" : "待配置")
                    .font(.caption.bold())
                    .foregroundStyle(connected ? ColdCoffeePalette.emerald : ColdCoffeePalette.crimson)
                    .padding(.horizontal, 10)
                    .padding(.vertical, 6)
                    .background(connected ? ColdCoffeePalette.emeraldSoft : ColdCoffeePalette.crimsonSoft)
                    .overlay(
                        Capsule().stroke((connected ? ColdCoffeePalette.emerald : ColdCoffeePalette.crimson).opacity(0.45), lineWidth: 1)
                    )
                    .clipShape(Capsule())
            }
            Button("管理中转") { action() }
                .buttonStyle(.borderless)
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(ColdCoffeePalette.violetGlow)
        }
    }
}

private struct StatusCard: View {
    let text: String
    var body: some View {
        Card(background: ColdCoffeePalette.surfaceElevated, border: ColdCoffeePalette.violet.opacity(0.30)) {
            Text("今日状态")
                .font(.system(.caption, design: .monospaced).weight(.bold))
                .foregroundStyle(ColdCoffeePalette.violetGlow)
            Text(text)
                .font(.headline)
                .foregroundStyle(ColdCoffeePalette.textPrimary)
            Text("Key 只用于你配置的服务商请求，不写入公开仓库。")
                .font(.caption)
                .foregroundStyle(ColdCoffeePalette.textSecondary)
        }
    }
}

private struct EmptyChat: View {
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("开始一段冷咖啡对话")
                .font(.title3.bold())
                .foregroundStyle(ColdCoffeePalette.textPrimary)
            Text("先在首页接入中转、读取模型，再回来发送消息。")
                .foregroundStyle(ColdCoffeePalette.textSecondary)
        }
        .padding(.vertical, 44)
    }
}

private struct MessageBubble: View {
    let message: ChatMessage
    var body: some View {
        HStack {
            if message.role == "assistant" { Spacer(minLength: 28) }
            VStack(alignment: .leading, spacing: 7) {
                HStack(spacing: 6) {
                    if message.role == "assistant" {
                        Image("BrandPortrait")
                            .resizable()
                            .scaledToFill()
                            .frame(width: 20, height: 20)
                            .clipShape(RoundedRectangle(cornerRadius: 6))
                            .overlay(RoundedRectangle(cornerRadius: 6).stroke(ColdCoffeePalette.violet.opacity(0.4), lineWidth: 1))
                            .accessibilityHidden(true)
                    }
                    Text(message.role == "assistant" ? "冷咖啡 · 助手" : "你")
                        .font(.system(.caption, design: .monospaced).bold())
                        .foregroundStyle(message.role == "assistant" ? ColdCoffeePalette.violetGlow : ColdCoffeePalette.crimson)
                }
                if !message.content.isEmpty || message.attachmentName == nil {
                    Text(message.content.isEmpty ? "…" : message.content)
                        .font(.body)
                        .foregroundStyle(ColdCoffeePalette.textPrimary)
                }
                if let name = message.attachmentName {
                    Label(message.storedFile.map { "已存储：\(name) · 编号 \($0)" } ?? name, systemImage: "paperclip")
                        .lineLimit(2)
                        .font(.caption)
                        .foregroundStyle(ColdCoffeePalette.cyan)
                        .accessibilityIdentifier("chat-sent-file")
                }
                if message.imageDataBase64 != nil {
                    Label("已附加图片", systemImage: "photo")
                        .font(.caption)
                        .foregroundStyle(ColdCoffeePalette.textSecondary)
                }
            }
            .padding(14)
            .background(message.role == "assistant" ? ColdCoffeePalette.surfaceElevated : ColdCoffeePalette.violetSoft)
            .overlay(
                RoundedRectangle(cornerRadius: 18)
                    .stroke(message.role == "assistant" ? ColdCoffeePalette.glassBorder : ColdCoffeePalette.crimson.opacity(0.38), lineWidth: 1)
            )
            .clipShape(RoundedRectangle(cornerRadius: 18))
            if message.role != "assistant" { Spacer(minLength: 28) }
        }
    }
}

private struct Card<Content: View>: View {
    let background: Color
    let border: Color
    let content: Content

    init(
        background: Color = ColdCoffeePalette.glassCard,
        border: Color = ColdCoffeePalette.glassBorder,
        @ViewBuilder content: @escaping () -> Content
    ) {
        self.background = background
        self.border = border
        self.content = content()
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            content
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .obsidianGlassCard(fill: background, border: border, cornerRadius: 20)
    }
}

private struct PrimaryButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .padding(.vertical, 15)
            .background(ColdCoffeePalette.accentGradient.opacity(configuration.isPressed ? 0.8 : 1))
            .foregroundStyle(.white)
            .font(.headline)
            .clipShape(RoundedRectangle(cornerRadius: 16))
            .shadow(color: ColdCoffeePalette.violet.opacity(0.34), radius: 12, x: 0, y: 6)
    }
}

private struct PrimaryIconButtonStyle: ButtonStyle {
    var isStop: Bool = false

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .foregroundStyle(.white)
            .background(
                (isStop
                    ? LinearGradient(colors: [ColdCoffeePalette.crimsonDeep, ColdCoffeePalette.crimson], startPoint: .topLeading, endPoint: .bottomTrailing)
                    : ColdCoffeePalette.accentGradient)
                .opacity(configuration.isPressed ? 0.78 : 1)
            )
            .clipShape(Circle())
            .shadow(color: (isStop ? ColdCoffeePalette.crimson : ColdCoffeePalette.violet).opacity(0.35), radius: 8)
    }
}
