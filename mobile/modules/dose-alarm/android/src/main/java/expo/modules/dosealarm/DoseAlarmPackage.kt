package expo.modules.dosealarm

import android.app.Activity
import android.app.Application
import android.content.Context
import android.os.Bundle
import expo.modules.core.interfaces.ApplicationLifecycleListener
import expo.modules.core.interfaces.Package

/**
 * Any screen of the app opening while a reminder rings - its "Уусан" / "10 мин дараа" button,
 * a tap on it, the app opened by hand - stops the alarm clock here, natively, as the app's
 * JavaScript also does on becoming active (use-reminders: stopRinging). It does not wait for the
 * JavaScript, nor for React's own activity: when that cannot load or start (a dev build away
 * from its computer, real phone 2026.12.03 - it rang on after "Уусан", the dev launcher's screen
 * opening instead of the app's; a JS error) the sound still stops (H40). Only the alarm screen
 * itself is left ringing. As from the app, the reminder is not given back: the app answers it.
 * Found by Expo autolinking (a *Package.kt implementing Package).
 */
class DoseAlarmPackage : Package {
  override fun createApplicationLifecycleListeners(
    context: Context,
  ): List<ApplicationLifecycleListener> = listOf(StopOnOpen)

  private object StopOnOpen : ApplicationLifecycleListener, Application.ActivityLifecycleCallbacks {
    override fun onCreate(application: Application) {
      application.registerActivityLifecycleCallbacks(this)
    }

    override fun onActivityResumed(activity: Activity) {
      if (activity is DoseAlarmActivity) return
      val context = activity.applicationContext
      if (DoseAlarmService.isRinging()) {
        DoseAlarmService.stop(context)
      } else {
        // nothing rings: no service is started for nothing; a loud fallback goes, as from the app
        DoseAlarmFallback.cancel(context)
      }
    }

    override fun onActivityCreated(activity: Activity, savedInstanceState: Bundle?) = Unit

    override fun onActivityStarted(activity: Activity) = Unit

    override fun onActivityPaused(activity: Activity) = Unit

    override fun onActivityStopped(activity: Activity) = Unit

    override fun onActivitySaveInstanceState(activity: Activity, outState: Bundle) = Unit

    override fun onActivityDestroyed(activity: Activity) = Unit
  }
}
