package com.msgi.one

import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap
import com.google.firebase.FirebaseApp
import com.google.firebase.FirebaseOptions
import com.google.firebase.appcheck.AppCheckProviderFactory
import com.google.firebase.appcheck.FirebaseAppCheck
import com.google.firebase.appcheck.playintegrity.PlayIntegrityAppCheckProviderFactory

class MsgiAppCheckModule(reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  private var initialized = false
  private var firebaseApp: FirebaseApp? = null

  override fun getName(): String = "MsgiAppCheck"

  private fun resolveProviderFactory(): AppCheckProviderFactory {
    if (BuildConfig.DEBUG) {
      return try {
        val debugFactoryClass =
          Class.forName("com.google.firebase.appcheck.debug.DebugAppCheckProviderFactory")
        val getInstanceMethod = debugFactoryClass.getMethod("getInstance")
        getInstanceMethod.invoke(null) as AppCheckProviderFactory
      } catch (_: Throwable) {
        PlayIntegrityAppCheckProviderFactory.getInstance()
      }
    }
    return PlayIntegrityAppCheckProviderFactory.getInstance()
  }

  @ReactMethod
  fun configure(config: ReadableMap, promise: Promise) {
    try {
      val apiKey = config.getString("apiKey")?.trim().orEmpty()
      val applicationId = config.getString("appId")?.trim().orEmpty()
      val projectId = config.getString("projectId")?.trim().orEmpty()
      val storageBucket = config.getString("storageBucket")?.trim()
      val gcmSenderId = config.getString("messagingSenderId")?.trim()

      if (apiKey.isEmpty() || applicationId.isEmpty() || projectId.isEmpty()) {
        promise.reject(
          "appcheck/invalid-config",
          "Firebase App Check configuration is missing apiKey, appId, or projectId."
        )
        return
      }

      synchronized(this) {
        val existing = FirebaseApp.getApps(reactApplicationContext).firstOrNull {
          it.name == FirebaseApp.DEFAULT_APP_NAME
        }
        val app = existing ?: FirebaseApp.initializeApp(
          reactApplicationContext,
          FirebaseOptions.Builder()
            .setApiKey(apiKey)
            .setApplicationId(applicationId)
            .setProjectId(projectId)
            .apply {
              if (!storageBucket.isNullOrEmpty()) setStorageBucket(storageBucket)
              if (!gcmSenderId.isNullOrEmpty()) setGcmSenderId(gcmSenderId)
            }
            .build()
        )
        firebaseApp = app
        if (!initialized) {
          val appCheck = FirebaseAppCheck.getInstance(app)
          appCheck.installAppCheckProviderFactory(resolveProviderFactory())
          initialized = true
        }
      }
      promise.resolve(true)
    } catch (err: Throwable) {
      promise.reject("appcheck/init-failed", err.message ?: "Unable to initialize App Check.", err)
    }
  }

  private fun ensureAppCheck(): FirebaseAppCheck {
    val app = firebaseApp
      ?: FirebaseApp.getApps(reactApplicationContext).firstOrNull()
      ?: throw IllegalStateException("MsgiAppCheck.configure() must be called before requesting tokens.")
    return FirebaseAppCheck.getInstance(app)
  }

  @ReactMethod
  fun getAppCheckToken(forceRefresh: Boolean, promise: Promise) {
    try {
      ensureAppCheck()
        .getAppCheckToken(forceRefresh)
        .addOnSuccessListener { result ->
          val map = Arguments.createMap().apply {
            putString("token", result.token)
            putDouble("expireTimeMillis", (System.currentTimeMillis() + 300_000L).toDouble())
          }
          promise.resolve(map)
        }
        .addOnFailureListener { err ->
          promise.reject("appcheck/token-failed", err.message ?: "Failed to obtain App Check token.", err)
        }
    } catch (err: Throwable) {
      promise.reject("appcheck/token-failed", err.message ?: "Failed to obtain App Check token.", err)
    }
  }

  @ReactMethod
  fun getLimitedUseAppCheckToken(promise: Promise) {
    try {
      ensureAppCheck()
        .getLimitedUseToken()
        .addOnSuccessListener { result ->
          val map = Arguments.createMap().apply {
            putString("token", result.token)
            putDouble("expireTimeMillis", (System.currentTimeMillis() + 300_000L).toDouble())
          }
          promise.resolve(map)
        }
        .addOnFailureListener { err ->
          promise.reject(
            "appcheck/limited-use-failed",
            err.message ?: "Failed to obtain limited-use App Check token.",
            err
          )
        }
    } catch (err: Throwable) {
      promise.reject(
        "appcheck/limited-use-failed",
        err.message ?: "Failed to obtain limited-use App Check token.",
        err
      )
    }
  }
}
