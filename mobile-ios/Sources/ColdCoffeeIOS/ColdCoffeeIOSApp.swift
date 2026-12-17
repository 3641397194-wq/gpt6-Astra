// SPDX-License-Identifier: GPL-3.0-only
import SwiftUI
import Foundation
#if canImport(UIKit)
import UIKit
#endif

@main
struct ColdCoffeeIOSApp: App {
    @StateObject private var model = AppModel()
    @State private var showBootSplash = !ColdCoffeeIOSApp.shouldSkipBootSplash

    init() {
        #if canImport(UIKit)
        Self.configureObsidianChrome()
        #endif
    }

    var body: some Scene {
        WindowGroup {
            ZStack {
                RootView()
                if showBootSplash {
                    ColdCoffeeBootSplashView {
                        withAnimation(.easeOut(duration: 0.28)) {
                            showBootSplash = false
                        }
                    }
                    .transition(.opacity)
                    .zIndex(10)
                }
            }
            .environmentObject(model)
            .preferredColorScheme(model.colorScheme ?? .dark)
            .onAppear {
                #if DEBUG
                if let tab = Self.screenshotTab { model.tab = tab }
                #endif
            }
        }
    }

    private static var shouldSkipBootSplash: Bool {
        let arguments = ProcessInfo.processInfo.arguments
        let environment = ProcessInfo.processInfo.environment
        if arguments.contains("--coldcoffee-skip-boot")
            || arguments.contains("--coldcoffee-screenshot-tab")
            || arguments.contains("-AppleLanguages") {
            return true
        }
        if environment["XCTestConfigurationFilePath"] != nil
            || environment["XCTestSessionIdentifier"] != nil
            || environment["XCTestBundlePath"] != nil {
            return true
        }
        return false
    }

    #if canImport(UIKit)
    private static func configureObsidianChrome() {
        let obsidian = UIColor(red: 0.027, green: 0.024, blue: 0.043, alpha: 0.94)
        let violet = UIColor(red: 0.659, green: 0.333, blue: 0.969, alpha: 1.0)
        let muted = UIColor(red: 0.420, green: 0.392, blue: 0.510, alpha: 1.0)
        let border = UIColor(red: 0.659, green: 0.333, blue: 0.969, alpha: 0.24)
        let textPrimary = UIColor(red: 0.973, green: 0.969, blue: 0.988, alpha: 1.0)

        let tabAppearance = UITabBarAppearance()
        tabAppearance.configureWithOpaqueBackground()
        tabAppearance.backgroundColor = obsidian
        tabAppearance.shadowColor = border
        tabAppearance.stackedLayoutAppearance.selected.iconColor = violet
        tabAppearance.stackedLayoutAppearance.selected.titleTextAttributes = [.foregroundColor: violet]
        tabAppearance.stackedLayoutAppearance.normal.iconColor = muted
        tabAppearance.stackedLayoutAppearance.normal.titleTextAttributes = [.foregroundColor: muted]
        UITabBar.appearance().standardAppearance = tabAppearance
        UITabBar.appearance().scrollEdgeAppearance = tabAppearance

        let navAppearance = UINavigationBarAppearance()
        navAppearance.configureWithOpaqueBackground()
        navAppearance.backgroundColor = obsidian
        navAppearance.shadowColor = border
        navAppearance.titleTextAttributes = [.foregroundColor: textPrimary]
        navAppearance.largeTitleTextAttributes = [.foregroundColor: textPrimary]
        UINavigationBar.appearance().standardAppearance = navAppearance
        UINavigationBar.appearance().scrollEdgeAppearance = navAppearance
    }
    #endif

    #if DEBUG
    private static var screenshotTab: AppModel.Tab? {
        let arguments = ProcessInfo.processInfo.arguments
        guard let index = arguments.firstIndex(of: "--coldcoffee-screenshot-tab"),
              arguments.indices.contains(index + 1) else { return nil }
        switch arguments[index + 1] {
        case "home": return .home
        case "chat": return .chat
        case "work": return .work
        case "community": return .community
        default: return nil
        }
    }
    #endif
}
