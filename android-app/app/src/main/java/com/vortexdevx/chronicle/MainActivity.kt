package com.vortexdevx.chronicle

import android.Manifest
import android.annotation.SuppressLint
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.view.View
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.webkit.ValueCallback
import android.widget.Button
import android.widget.ProgressBar
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.core.content.edit
import androidx.core.net.toUri
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.lifecycle.lifecycleScope
import com.google.firebase.FirebaseApp
import com.google.firebase.installations.FirebaseInstallations
import com.google.firebase.messaging.FirebaseMessaging
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.util.UUID

class MainActivity : ComponentActivity() {
    private lateinit var webView: WebView
    private lateinit var progressBar: ProgressBar
    private lateinit var errorPanel: View
    private val baseUri = BuildConfig.CHRONICLE_BASE_URL.toUri()
    private val preferences by lazy {
        getSharedPreferences(PushConstants.PREFERENCES, MODE_PRIVATE)
    }
    private var permissionPromptRequested = false
    private var pushSyncInFlight = false
    private var lastSyncedRegistration: String? = null
    private var pendingFileSelection: ValueCallback<Array<Uri>>? = null
    private val fileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult(),
    ) { result ->
        val selected = WebChromeClient.FileChooserParams.parseResult(
            result.resultCode,
            result.data,
        )?.filter { it.scheme == "content" }?.toTypedArray()?.takeIf { it.isNotEmpty() }
        pendingFileSelection?.onReceiveValue(selected)
        pendingFileSelection = null
    }
    private val notificationPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission(),
    ) { granted ->
        permissionPromptRequested = false
        preferences.edit {
            putBoolean(PushConstants.NOTIFICATION_PERMISSION_REQUESTED, true)
        }
        if (granted) {
            updatePushAutoInit(enabled = true, onSuccess = ::checkSignedInForPush)
        } else if (FirebaseApp.getApps(this).isNotEmpty()) {
            updatePushAutoInit(enabled = false)
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        setContentView(R.layout.activity_main)
        createNotificationChannel()

        val root = findViewById<View>(R.id.root)
        ViewCompat.setOnApplyWindowInsetsListener(root) { view, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            insets
        }

        webView = findViewById(R.id.web_view)
        progressBar = findViewById(R.id.page_progress)
        errorPanel = findViewById(R.id.error_panel)
        findViewById<Button>(R.id.retry_button).setOnClickListener {
            errorPanel.visibility = View.GONE
            webView.reload()
        }

        configureWebView()
        onBackPressedDispatcher.addCallback(
            this,
            object : OnBackPressedCallback(true) {
                override fun handleOnBackPressed() {
                    if (webView.canGoBack()) {
                        webView.goBack()
                    } else {
                        isEnabled = false
                        onBackPressedDispatcher.onBackPressed()
                    }
                }
            },
        )
        ensureInstallationCookie {
            val requestedPath = pathFromIntent(intent)
            val restored = if (requestedPath == null) savedInstanceState?.let { state ->
                webView.restoreState(state) != null
            } ?: false else false
            if (!restored) {
                loadPath(
                    requestedPath
                        ?: savedInstanceState?.getString(STATE_LAST_PATH)
                        ?: preferences.getString(PushConstants.LAST_WEB_PATH, null)
                        ?: "/home",
                )
            }
        }
    }

    @SuppressLint("SetJavaScriptEnabled", "JavascriptInterface")
    private fun configureWebView() {
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
        CookieManager.getInstance().apply {
            setAcceptCookie(true)
            setAcceptThirdPartyCookies(webView, false)
        }

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = true
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            mediaPlaybackRequiresUserGesture = true
            setSupportZoom(false)
            builtInZoomControls = false
            displayZoomControls = false
            safeBrowsingEnabled = true
            userAgentString = "$userAgentString ChronicleAndroid/${BuildConfig.VERSION_NAME}"
        }
        webView.addJavascriptInterface(NativeCallback(), "ChronicleNative")
        webView.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                view: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?,
            ): Boolean {
                if (filePathCallback == null) return false
                pendingFileSelection?.onReceiveValue(null)
                pendingFileSelection = null
                if (view?.url?.let(::isTrustedUrl) != true || fileChooserParams == null) {
                    filePathCallback.onReceiveValue(null)
                    return true
                }

                return try {
                    pendingFileSelection = filePathCallback
                    fileChooserLauncher.launch(fileChooserParams.createIntent())
                    true
                } catch (_: Exception) {
                    pendingFileSelection = null
                    filePathCallback.onReceiveValue(null)
                    true
                }
            }

            override fun onProgressChanged(view: WebView?, newProgress: Int) {
                progressBar.progress = newProgress
                progressBar.visibility = if (newProgress in 1..99) View.VISIBLE else View.GONE
            }
        }
        webView.webViewClient = object : WebViewClient() {
            override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
                errorPanel.visibility = View.GONE
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                if (url?.let(::isTrustedUrl) == true) {
                    persistLastWebPath(url)
                    requestNotificationPermission(fromUser = false)
                    checkSignedInForPush()
                }
            }

            override fun shouldOverrideUrlLoading(
                view: WebView?,
                request: WebResourceRequest?,
            ): Boolean {
                val uri = request?.url ?: return false
                if (isTrustedUri(uri)) return false
                openExternal(uri)
                return true
            }

            override fun onReceivedError(
                view: WebView?,
                request: WebResourceRequest?,
                error: WebResourceError?,
            ) {
                if (request?.isForMainFrame == true) errorPanel.visibility = View.VISIBLE
            }
        }
        webView.setDownloadListener { url, _, _, _, _ ->
            runCatching { openExternal(url.toUri()) }
        }
    }

    private fun ensureInstallationCookie(onReady: () -> Unit) {
        val installationId = preferences.getString(PushConstants.INSTALLATION_ID, null)
            ?: UUID.randomUUID().toString().also {
                preferences.edit { putString(PushConstants.INSTALLATION_ID, it) }
            }
        val cookie = "chronicle_android_installation=$installationId; Path=/; Secure; HttpOnly; SameSite=Lax"
        CookieManager.getInstance().setCookie(BuildConfig.CHRONICLE_BASE_URL, cookie) {
            CookieManager.getInstance().flush()
            runOnUiThread(onReady)
        }
    }

    private fun checkSignedInForPush() {
        val script = """
            (() => {
              fetch('/api/auth', { cache: 'no-store', credentials: 'include' })
                .then(response => ChronicleNative.onAuthState(response.ok))
                .catch(() => ChronicleNative.onAuthState(false));
            })();
        """.trimIndent()
        webView.evaluateJavascript(script, null)
    }

    private fun ensurePushPermissionAndSync(force: Boolean = false) {
        if (FirebaseApp.getApps(this).isEmpty()) {
            PushDebugLog.warn(this, "Push registration skipped", "Firebase is not configured")
            return
        }

        if (!hasNotificationPermission()) {
            PushDebugLog.warn(this, "Push registration waiting", "Notification permission missing")
            requestNotificationPermission(fromUser = false)
            return
        }

        updatePushAutoInit(enabled = true, onSuccess = { syncPushRegistration(force) })
    }

    private fun hasNotificationPermission(): Boolean =
        Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
            ContextCompat.checkSelfPermission(
                this,
                Manifest.permission.POST_NOTIFICATIONS,
            ) == PackageManager.PERMISSION_GRANTED

    private fun requestNotificationPermission(fromUser: Boolean) {
        if (FirebaseApp.getApps(this).isEmpty()) return

        if (hasNotificationPermission()) {
            updatePushAutoInit(enabled = true, onSuccess = ::checkSignedInForPush)
            return
        }

        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU || permissionPromptRequested) {
            return
        }

        val requestedBefore = preferences.getBoolean(
            PushConstants.NOTIFICATION_PERMISSION_REQUESTED,
            false,
        )
        if (!fromUser && requestedBefore) return

        if (
            fromUser &&
            requestedBefore &&
            !shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS)
        ) {
            openNotificationSettings()
            return
        }

        permissionPromptRequested = true
        notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
    }

    private fun openNotificationSettings() {
        runCatching {
            startActivity(
                Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
                    putExtra(Settings.EXTRA_APP_PACKAGE, packageName)
                },
            )
        }.recoverCatching {
            startActivity(
                Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                    data = "package:$packageName".toUri()
                },
            )
        }
    }

    private fun syncPushRegistration(force: Boolean = false) {
        if (pushSyncInFlight) {
            PushDebugLog.info(this, "Push registration already running")
            return
        }
        val pendingRegistration = preferences.getString(
            PushConstants.PENDING_FCM_REGISTRATION,
            null,
        )
        if (!pendingRegistration.isNullOrBlank()) {
            PushDebugLog.info(this, "Retrying pending push registration")
            pushSyncInFlight = true
            registerInstallationInWebSession(pendingRegistration)
            return
        }

        PushDebugLog.info(this, "Starting Firebase push registration", "force=$force")
        pushSyncInFlight = true
        FirebaseMessaging.getInstance().register()
            .addOnSuccessListener {
                FirebaseInstallations.getInstance().id
                    .addOnSuccessListener { installationId ->
                        if (installationId.isNullOrBlank()) {
                            PushDebugLog.warn(this, "Push registration failed", "Firebase ID is blank")
                            pushSyncInFlight = false
                        } else if (!force && installationId == lastSyncedRegistration) {
                            PushDebugLog.info(this, "Push registration already synced")
                            pushSyncInFlight = false
                        } else {
                            PushDebugLog.sensitive(this, "Firebase registration ready", installationId)
                            registerInstallationInWebSession(installationId)
                        }
                    }
                    .addOnFailureListener { error ->
                        PushDebugLog.error(this, "Firebase ID lookup failed", error)
                        pushSyncInFlight = false
                    }
            }
            .addOnFailureListener { error ->
                PushDebugLog.error(this, "Firebase registration failed", error)
                pushSyncInFlight = false
            }
    }

    private fun registerInstallationInWebSession(registrationId: String) {
        preferences.edit {
            putString(PushConstants.PENDING_FCM_REGISTRATION, registrationId)
        }
        PushDebugLog.info(this, "Registering push device with Chronicle")
        val enableNotifications = !preferences.getBoolean(
            PushConstants.PUSH_ONBOARDED,
            false,
        )
        val body = JSONObject().apply {
            put("token", registrationId)
            put("appVersion", BuildConfig.VERSION_NAME)
            put("enableNotifications", enableNotifications)
        }.toString()
        val script = """
            (() => {
              fetch('/api/push/devices', {
                method: 'POST',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: ${JSONObject.quote(body)}
              })
                .then(async response => {
                  let message = '';
                  if (!response.ok) {
                    const payload = await response.json().catch(() => null);
                    message = payload?.error?.message || payload?.message || '';
                  }
                  ChronicleNative.onPushRegistrationResult(
                    response.ok,
                    ${JSONObject.quote(registrationId)},
                    response.status,
                    message
                  );
                })
                .catch(error => ChronicleNative.onPushRegistrationResult(
                  false,
                  ${JSONObject.quote(registrationId)},
                  0,
                  String(error)
                ));
            })();
        """.trimIndent()
        webView.evaluateJavascript(script, null)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        pathFromIntent(intent)?.let(::loadPath)
    }

    override fun onResume() {
        super.onResume()
        if (!::webView.isInitialized) return
        webView.onResume()
        if (FirebaseApp.getApps(this).isEmpty()) return

        if (hasNotificationPermission()) {
            updatePushAutoInit(enabled = true, onSuccess = ::checkSignedInForPush)
        }
    }

    override fun onPause() {
        if (::webView.isInitialized) webView.onPause()
        persistSessionCookies()
        super.onPause()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        if (::webView.isInitialized) {
            webView.saveState(outState)
            webView.url?.let { url ->
                trustedPathFromUrl(url)?.let { path ->
                    outState.putString(STATE_LAST_PATH, path)
                }
            }
        }
        super.onSaveInstanceState(outState)
    }

    private fun persistSessionCookies() {
        lifecycleScope.launch(Dispatchers.IO) {
            CookieManager.getInstance().flush()
        }
    }

    private fun updatePushAutoInit(enabled: Boolean, onSuccess: (() -> Unit)? = null) {
        lifecycleScope.launch(Dispatchers.IO) {
            val updated = runCatching {
                FirebaseMessaging.getInstance().isAutoInitEnabled = enabled
            }.isSuccess
            if (updated && onSuccess != null) {
                withContext(Dispatchers.Main.immediate) {
                    onSuccess()
                }
            }
        }
    }

    override fun onDestroy() {
        pendingFileSelection?.onReceiveValue(null)
        pendingFileSelection = null
        if (::webView.isInitialized) {
            webView.removeJavascriptInterface("ChronicleNative")
            webView.stopLoading()
            webView.destroy()
        }
        super.onDestroy()
    }

    private fun loadPath(path: String) {
        webView.loadUrl(BuildConfig.CHRONICLE_BASE_URL + sanitizePath(path))
    }

    private fun pathFromIntent(intent: Intent?): String? =
        intent?.getStringExtra(EXTRA_PATH)?.let(::sanitizePath)

    private fun sanitizePath(value: String): String {
        if (!value.startsWith('/') || value.startsWith("//")) return "/home"
        return value
    }

    private fun persistLastWebPath(url: String) {
        trustedPathFromUrl(url)?.let { path ->
            preferences.edit { putString(PushConstants.LAST_WEB_PATH, path) }
        }
    }

    private fun trustedPathFromUrl(url: String): String? = runCatching {
        val uri = url.toUri()
        if (!isTrustedUri(uri)) {
            null
        } else {
            val path = uri.encodedPath ?: "/home"
            sanitizePath(path + (uri.encodedQuery?.let { "?$it" } ?: ""))
        }
    }.getOrNull()

    private fun isTrustedUrl(url: String): Boolean =
        runCatching { isTrustedUri(url.toUri()) }.getOrDefault(false)

    private fun isTrustedUri(uri: Uri): Boolean =
        uri.scheme == "https" && uri.host.equals(baseUri.host, ignoreCase = true)

    private fun openExternal(uri: Uri) {
        runCatching { startActivity(Intent(Intent.ACTION_VIEW, uri)) }
    }

    private inner class NativeCallback {
        @JavascriptInterface
        fun onAuthState(authenticated: Boolean) {
            if (authenticated) {
                PushDebugLog.info(this@MainActivity, "Authenticated push sync allowed")
                runOnUiThread { ensurePushPermissionAndSync() }
            } else {
                PushDebugLog.warn(this@MainActivity, "Push registration waiting", "User is signed out")
            }
        }

        @JavascriptInterface
        fun onPushRegistrationResult(
            success: Boolean,
            registrationId: String,
            status: Int,
            message: String,
        ) {
            runOnUiThread {
                pushSyncInFlight = false
                if (success) {
                    PushDebugLog.info(this@MainActivity, "Chronicle push registration saved")
                    lastSyncedRegistration = registrationId
                    preferences.edit {
                        putBoolean(PushConstants.PUSH_ONBOARDED, true)
                        remove(PushConstants.PENDING_FCM_REGISTRATION)
                    }
                } else {
                    PushDebugLog.warn(
                        this@MainActivity,
                        "Chronicle push registration failed",
                        "status=$status ${message.take(160)}".trim(),
                    )
                }
            }
        }

        @JavascriptInterface
        fun requestNotificationPermission() {
            runOnUiThread {
                requestNotificationPermission(fromUser = true)
            }
        }

        @JavascriptInterface
        fun syncPushRegistration() {
            runOnUiThread {
                ensurePushPermissionAndSync(force = true)
            }
        }

        @JavascriptInterface
        fun persistSessionCookies() {
            this@MainActivity.persistSessionCookies()
        }
    }

    companion object {
        const val EXTRA_PATH = "path"
        private const val STATE_LAST_PATH = "chronicle_last_path"
    }

    private fun createNotificationChannel() {
        getSystemService(NotificationManager::class.java).createNotificationChannel(
            NotificationChannel(
                PushConstants.CHANNEL_ID,
                getString(R.string.notification_channel_name),
                NotificationManager.IMPORTANCE_DEFAULT,
            ).apply {
                description = getString(R.string.notification_channel_description)
                enableVibration(true)
            },
        )
    }
}
