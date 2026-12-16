package com.vortexdevx.chronicle

import android.content.Context
import android.util.Log
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.CopyOnWriteArraySet

object PushDebugLog {
    private const val TAG = "ChroniclePush"
    private const val PREFERENCES = "chronicle_push_debug"
    private const val LOGS = "logs"
    private const val MAX_LINES = 300
    private val listeners = CopyOnWriteArraySet<(String) -> Unit>()
    private val lock = Any()

    fun info(context: Context, event: String, details: String = "") {
        record(context, "INFO", event, details)
    }

    fun warn(context: Context, event: String, details: String = "") {
        record(context, "WARN", event, details)
    }

    fun error(context: Context, event: String, error: Throwable? = null) {
        record(
            context,
            "ERROR",
            event,
            error?.let { "${it.javaClass.simpleName}: ${it.message.orEmpty()}" }.orEmpty(),
        )
    }

    fun sensitive(context: Context, event: String, value: String) {
        val details = if (BuildConfig.DEBUG) value else mask(value)
        record(context, "INFO", event, details)
    }

    fun read(context: Context): String =
        context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)
            .getString(LOGS, "")
            .orEmpty()

    fun clear(context: Context) {
        synchronized(lock) {
            context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)
                .edit()
                .remove(LOGS)
                .apply()
        }
        listeners.forEach { it("") }
    }

    fun subscribe(listener: (String) -> Unit) {
        listeners += listener
    }

    fun unsubscribe(listener: (String) -> Unit) {
        listeners -= listener
    }

    private fun record(context: Context, level: String, event: String, details: String) {
        val time = SimpleDateFormat("HH:mm:ss.SSS", Locale.US).format(Date())
        val line = buildString {
            append(time)
            append("  ")
            append(level.padEnd(5))
            append("  ")
            append(event)
            if (details.isNotBlank()) {
                append("\n           ")
                append(details)
            }
        }

        when (level) {
            "ERROR" -> Log.e(TAG, line)
            "WARN" -> Log.w(TAG, line)
            else -> Log.i(TAG, line)
        }

        synchronized(lock) {
            val preferences = context.applicationContext.getSharedPreferences(
                PREFERENCES,
                Context.MODE_PRIVATE,
            )
            val lines = (preferences.getString(LOGS, "").orEmpty().lineSequence() + line.lineSequence())
                .toList()
                .takeLast(MAX_LINES)
            preferences.edit().putString(LOGS, lines.joinToString("\n")).apply()
        }
        listeners.forEach { it(line) }
    }

    private fun mask(value: String): String = when {
        value.length <= 12 -> "***"
        else -> "${value.take(6)}…${value.takeLast(6)}"
    }
}
