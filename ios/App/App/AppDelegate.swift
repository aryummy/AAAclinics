import UIKit
import Capacitor

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {

    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        // Override point for customization after application launch.
        return true
    }

    func applicationWillResignActive(_ application: UIApplication) {
        // Sent when the application is about to move from active to inactive state. This can occur for certain types of temporary interruptions (such as an incoming phone call or SMS message) or when the user quits the application and it begins the transition to the background state.
        // Use this method to pause ongoing tasks, disable timers, and invalidate graphics rendering callbacks. Games should use this method to pause the game.
    }

    func applicationDidEnterBackground(_ application: UIApplication) {
        // Use this method to release shared resources, save user data, invalidate timers, and store enough application state information to restore your application to its current state in case it is terminated later.
        // If your application supports background execution, this method is called instead of applicationWillTerminate: when the user quits.
    }

    func applicationWillEnterForeground(_ application: UIApplication) {
        // Called as part of the transition from the background to the active state; here you can undo many of the changes made on entering the background.
    }

    func applicationDidBecomeActive(_ application: UIApplication) {
        // Restart any tasks that were paused (or not yet started) while the application was inactive. If the application was previously in the background, optionally refresh the user interface.
    }

    func applicationWillTerminate(_ application: UIApplication) {
        // Called when the application is about to terminate. Save data if appropriate. See also applicationDidEnterBackground:.
    }

    func application(_ app: UIApplication, open url: URL, options: [UIApplication.OpenURLOptionsKey: Any] = [:]) -> Bool {
        // Called when the app was launched with a url. Feel free to add additional processing here,
        // but if you want the App API to support tracking app url opens, make sure to keep this call
        return ApplicationDelegateProxy.shared.application(app, open: url, options: options)
    }

    func application(_ application: UIApplication, continue userActivity: NSUserActivity, restorationHandler: @escaping ([UIUserActivityRestoring]?) -> Void) -> Bool {
        // Called when the app was launched with an activity, including Universal Links.
        // Feel free to add additional processing here, but if you want the App API to support
        // tracking app url opens, make sure to keep this call
        return ApplicationDelegateProxy.shared.application(application, continue: userActivity, restorationHandler: restorationHandler)
    }

    // Apple's answer to registerForRemoteNotifications (PushPlugin below).
    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        PushPlugin.current?.registered(deviceToken)
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        PushPlugin.current?.notRegistered(error)
    }

    func application(_ application: UIApplication,
                     configurationForConnecting connectingSceneSession: UISceneSession,
                     options: UIScene.ConnectionOptions) -> UISceneConfiguration {

        let config = UISceneConfiguration(name: "Default Configuration", sessionRole: connectingSceneSession.role)
        config.delegateClass = SceneDelegate.self
        return config
    }

}

// MARK: - Sign in with Apple
// Apple's own sign-in sheet, for the page's "Continue with Apple" button. The page sends a hashed one-time code (nonce); Apple hands back a signed
// token, which the page passes to the sign-in service with the unhashed code. Nothing here stores anything. Name and email come only on the first sign-in.
// available() says whether this build may use it at all: only a build signed with a paid team and the Sign in with Apple entitlement can.
import AuthenticationServices

@objc(AppleSignInPlugin)
public class AppleSignInPlugin: CAPPlugin, CAPBridgedPlugin, ASAuthorizationControllerDelegate, ASAuthorizationControllerPresentationContextProviding {
    public let identifier = "AppleSignInPlugin"
    public let jsName = "AppleSignIn"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "available", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "authorize", returnType: CAPPluginReturnPromise)
    ]
    private var pending: CAPPluginCall?

    @objc func available(_ call: CAPPluginCall) {
        let on = (Bundle.main.object(forInfoDictionaryKey: "LVLAppleSignIn") as? String ?? "").uppercased() == "YES"
        call.resolve(["available": on])
    }

    @objc func authorize(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if let old = self.pending { old.reject("Another sign-in started.", "CANCELED") }
            let request = ASAuthorizationAppleIDProvider().createRequest()
            request.requestedScopes = [.fullName, .email]
            request.nonce = call.getString("nonce")
            self.pending = call
            let controller = ASAuthorizationController(authorizationRequests: [request])
            controller.delegate = self
            controller.presentationContextProvider = self
            controller.performRequests()
        }
    }

    public func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
        return self.bridge?.viewController?.view.window ?? ASPresentationAnchor()
    }

    public func authorizationController(controller: ASAuthorizationController, didCompleteWithAuthorization authorization: ASAuthorization) {
        guard let call = pending else { return }
        pending = nil
        guard let cred = authorization.credential as? ASAuthorizationAppleIDCredential,
              let data = cred.identityToken, let token = String(data: data, encoding: .utf8) else {
            call.reject("Apple did not send a sign-in token.", "FAILED")
            return
        }
        call.resolve([
            "identityToken": token,
            // A one-time code (five minutes). Used only when deleting an account, to revoke the app's access to the Apple ID (apple-revoke).
            "authorizationCode": cred.authorizationCode.flatMap { String(data: $0, encoding: .utf8) } ?? "",
            "givenName": cred.fullName?.givenName ?? "",
            "familyName": cred.fullName?.familyName ?? "",
            "email": cred.email ?? ""
        ])
    }

    public func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
        guard let call = pending else { return }
        pending = nil
        let canceled = (error as? ASAuthorizationError)?.code == .canceled
        call.reject(error.localizedDescription, canceled ? "CANCELED" : "FAILED")
    }
}

// MARK: - Notifications
// "Your appointment was updated", sent by the clinic's staff page (supabase/functions/notify-visit). The page decides when to ask and keeps the phone's
// address; this only talks to iOS. Like Sign in with Apple it needs a build signed with a paid team and App/AppleSignIn.entitlements, which holds both,
// so available goes by the same LVLAppleSignIn setting.
//   state     { available, permission: 'ask' | 'on' | 'off' }        'off': the person said no, and only the Settings app can change it
//   ask       iOS's own question. { permission }
//   register  this phone's address at Apple. { token, app, sandbox }  sandbox: a copy put on the phone from Xcode (a Debug build)
//   stop      no more notifications to this phone
//   settings  opens this app's page in the Settings app
//   opened    { opened } true once after a notification was tapped. The page asks when it starts, and when the "opened" event says so
import UserNotifications

@objc(PushPlugin)
public class PushPlugin: CAPPlugin, CAPBridgedPlugin, NotificationHandlerProtocol {
    public let identifier = "PushPlugin"
    public let jsName = "Push"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "state", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "ask", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "register", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "settings", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "opened", returnType: CAPPluginReturnPromise)
    ]
    static weak var current: PushPlugin?
    /// A notification was tapped and the page has not been told yet. Set by SceneDelegate too, when the tap is what started the app.
    static var tapped = false
    private var pending: [CAPPluginCall] = []

    override public func load() {
        PushPlugin.current = self
        bridge?.notificationRouter.pushNotificationHandler = self
    }

    private func word(_ status: UNAuthorizationStatus) -> String {
        switch status {
        case .notDetermined: return "ask"
        case .denied: return "off"
        default: return "on"
        }
    }

    @objc func state(_ call: CAPPluginCall) {
        let on = (Bundle.main.object(forInfoDictionaryKey: "LVLAppleSignIn") as? String ?? "").uppercased() == "YES"
        UNUserNotificationCenter.current().getNotificationSettings { settings in
            call.resolve(["available": on, "permission": self.word(settings.authorizationStatus)])
        }
    }

    @objc func ask(_ call: CAPPluginCall) {
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { granted, _ in
            call.resolve(["permission": granted ? "on" : "off"])
        }
    }

    @objc func register(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.pending.append(call)
            UIApplication.shared.registerForRemoteNotifications()
        }
    }

    func registered(_ data: Data) {
        #if DEBUG
        let sandbox = true
        #else
        let sandbox = false
        #endif
        let token = data.map { String(format: "%02x", $0) }.joined()
        let calls = pending
        pending = []
        for call in calls { call.resolve(["token": token, "app": Bundle.main.bundleIdentifier ?? "", "sandbox": sandbox]) }
    }

    func notRegistered(_ error: Error) {
        let calls = pending
        pending = []
        for call in calls { call.reject(error.localizedDescription, "FAILED") }
    }

    @objc func stop(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            UIApplication.shared.unregisterForRemoteNotifications()
            UNUserNotificationCenter.current().removeAllDeliveredNotifications()
            call.resolve()
        }
    }

    @objc func settings(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
            call.resolve()
        }
    }

    @objc func opened(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            call.resolve(["opened": PushPlugin.tapped])
            PushPlugin.tapped = false
        }
    }

    // While the app is open the notification still drops down from the top.
    public func willPresent(notification: UNNotification) -> UNNotificationPresentationOptions {
        return [.banner, .list, .sound]
    }

    public func didReceive(response: UNNotificationResponse) {
        guard response.actionIdentifier == UNNotificationDefaultActionIdentifier else { return }
        PushPlugin.tapped = true
        notifyListeners("opened", data: [:])
    }
}
