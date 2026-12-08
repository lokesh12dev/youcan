import Flutter
import PhotosUI
import UIKit
import UniformTypeIdentifiers

@main
@objc class AppDelegate: FlutterAppDelegate, FlutterImplicitEngineDelegate {
  private var nativeFileCoordinator: ForgeNativeFileCoordinator?

  override func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
  ) -> Bool {
    return super.application(application, didFinishLaunchingWithOptions: launchOptions)
  }

  func didInitializeImplicitFlutterEngine(_ engineBridge: FlutterImplicitEngineBridge) {
    GeneratedPluginRegistrant.register(with: engineBridge.pluginRegistry)
    let channel = FlutterMethodChannel(
      name: "forge/native_files",
      binaryMessenger: engineBridge.applicationRegistrar.messenger()
    )
    let coordinator = ForgeNativeFileCoordinator()
    self.nativeFileCoordinator = coordinator
    channel.setMethodCallHandler { [weak coordinator] call, result in
      coordinator?.handle(call: call, result: result)
    }
  }
}

private final class ForgeNativeFileCoordinator: NSObject,
  PHPickerViewControllerDelegate,
  UIDocumentPickerDelegate
{
  private var pendingResult: FlutterResult?

  func handle(call: FlutterMethodCall, result: @escaping FlutterResult) {
    switch call.method {
    case "shareFile":
      guard let args = call.arguments as? [String: Any],
            let path = args["path"] as? String else {
        result(FlutterError(code: "INVALID_ARGS", message: "Missing path", details: nil))
        return
      }
      let url = URL(fileURLWithPath: path)
      DispatchQueue.main.async {
        guard let presenter = Self.topViewController() else {
          result(false)
          return
        }
        let vc = UIActivityViewController(activityItems: [url], applicationActivities: nil)
        if let pop = vc.popoverPresentationController {
          pop.sourceView = presenter.view
          pop.sourceRect = CGRect(
            x: presenter.view.bounds.midX,
            y: presenter.view.bounds.midY,
            width: 1,
            height: 1
          )
        }
        presenter.present(vc, animated: true) {
          result(true)
        }
      }
    case "pickImage":
      guard pendingResult == nil else {
        result(FlutterError(code: "BUSY", message: "Picker already open", details: nil))
        return
      }
      pendingResult = result
      DispatchQueue.main.async {
        guard let presenter = Self.topViewController() else {
          self.finishPick(nil)
          return
        }
        var config = PHPickerConfiguration()
        config.selectionLimit = 1
        config.filter = .images
        let picker = PHPickerViewController(configuration: config)
        picker.delegate = self
        presenter.present(picker, animated: true)
      }
    case "pickDocument":
      guard pendingResult == nil else {
        result(FlutterError(code: "BUSY", message: "Picker already open", details: nil))
        return
      }
      pendingResult = result
      DispatchQueue.main.async {
        guard let presenter = Self.topViewController() else {
          self.finishPick(nil)
          return
        }
        let picker = UIDocumentPickerViewController(
          forOpeningContentTypes: [UTType.pdf, UTType.plainText],
          asCopy: true
        )
        picker.delegate = self
        picker.allowsMultipleSelection = false
        presenter.present(picker, animated: true)
      }
    default:
      result(FlutterMethodNotImplemented)
    }
  }

  private func finishPick(_ value: [String: Any]?) {
    let cb = pendingResult
    pendingResult = nil
    DispatchQueue.main.async {
      cb?(value)
    }
  }

  func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
    picker.dismiss(animated: true)
    guard let provider = results.first?.itemProvider else {
      finishPick(nil)
      return
    }
    if provider.canLoadObject(ofClass: UIImage.self) {
      provider.loadObject(ofClass: UIImage.self) { object, _ in
        guard let image = object as? UIImage,
              let data = image.jpegData(compressionQuality: 0.85) else {
          self.finishPick(nil)
          return
        }
        let name = (provider.suggestedName ?? "photo") + ".jpg"
        self.finishPick([
          "filename": name,
          "mimeType": "image/jpeg",
          "bytes": FlutterStandardTypedData(bytes: data),
        ])
      }
      return
    }
    finishPick(nil)
  }

  func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
    guard let url = urls.first else {
      finishPick(nil)
      return
    }
    let accessed = url.startAccessingSecurityScopedResource()
    defer {
      if accessed { url.stopAccessingSecurityScopedResource() }
    }
    guard let data = try? Data(contentsOf: url) else {
      finishPick(nil)
      return
    }
    let ext = url.pathExtension.lowercased()
    let mime = ext == "txt" ? "text/plain" : "application/pdf"
    finishPick([
      "filename": url.lastPathComponent,
      "mimeType": mime,
      "bytes": FlutterStandardTypedData(bytes: data),
    ])
  }

  func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
    finishPick(nil)
  }

  private static func topViewController() -> UIViewController? {
    let scene = UIApplication.shared.connectedScenes
      .compactMap { $0 as? UIWindowScene }
      .first { $0.activationState == .foregroundActive }
    let root = scene?.windows.first { $0.isKeyWindow }?.rootViewController
    var current = root
    while let presented = current?.presentedViewController {
      current = presented
    }
    return current
  }
}
