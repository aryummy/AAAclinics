import UIKit
import UserNotifications
import WebKit
import Capacitor

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        // The app was started by tapping a notification: the page asks for this once it is up (PushPlugin.opened).
        if let tap = connectionOptions.notificationResponse, tap.actionIdentifier == UNNotificationDefaultActionIdentifier { PushPlugin.tapped = true }

        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = AppViewController()
        window?.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}

/// The app's one screen: Capacitor's web view with a cover over it while the page starts.
///
/// The cover is the launch picture again (LaunchScreen.storyboard: the cream, the mark in the middle), so when the phone takes its
/// launch picture away nothing changes on screen. The page draws the same mark in the same place (styles/app-patient.css) and then
/// says so (`lvlReady`, sent from src/pages/app/index.astro); only then does the cover fade. Without it the web view is a plain
/// cream screen for the second or two the page takes to start.
class AppViewController: CAPBridgeViewController, WKScriptMessageHandler {
    private static let ready = "lvlReady"
    /// If the page never reports in (a script error, a page without the splash), the cover still goes after this long.
    private static let longest: TimeInterval = 5
    private var cover: UIView?

    // Called while the view is being made, before the page starts to load, so the page finds the handler from its first script.
    // Sign in with Apple and notifications (AppleSignInPlugin and PushPlugin in AppDelegate.swift) are registered here too, so the page sees them from its first script.
    override func capacitorDidLoad() {
        webView?.configuration.userContentController.add(self, name: AppViewController.ready)
        bridge?.registerPluginInstance(AppleSignInPlugin())
        bridge?.registerPluginInstance(PushPlugin())
    }

    override func viewDidLoad() {
        super.viewDidLoad()

        let cream = UIColor(red: 240 / 255, green: 230 / 255, blue: 218 / 255, alpha: 1) // --mist, #f0e6da
        let cover = UIView(frame: view.bounds)
        cover.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        cover.backgroundColor = cream

        let mark = UIImageView(image: UIImage(named: "Splash"))
        mark.contentMode = .center
        mark.translatesAutoresizingMaskIntoConstraints = false
        cover.addSubview(mark)
        NSLayoutConstraint.activate([
            mark.centerXAnchor.constraint(equalTo: cover.centerXAnchor),
            mark.centerYAnchor.constraint(equalTo: cover.centerYAnchor)
        ])

        view.addSubview(cover)
        self.cover = cover

        DispatchQueue.main.asyncAfter(deadline: .now() + AppViewController.longest) { [weak self] in self?.lift() }
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.name == AppViewController.ready else { return }
        DispatchQueue.main.async { [weak self] in self?.lift() }
    }

    /// Fades the cover away, once. The page's mark is already under it, so the fade is not seen.
    private func lift() {
        guard let cover = cover else { return }
        self.cover = nil
        webView?.configuration.userContentController.removeScriptMessageHandler(forName: AppViewController.ready)
        UIView.animate(withDuration: 0.2, delay: 0.05, options: [.curveEaseOut, .allowUserInteraction], animations: {
            cover.alpha = 0
        }, completion: { _ in
            cover.removeFromSuperview()
        })
    }
}
