package expo.modules.dosealarm

import android.app.Activity
import android.content.Context
import expo.modules.core.interfaces.Package
import expo.modules.core.interfaces.ReactActivityLifecycleListener

/**
 * The app opened while a reminder rings - by its "Уусан" / "10 мин дараа" button, by a tap on
 * it, or by hand: the alarm clock stops here, natively, as the app's JavaScript also does on
 * becoming active (use-reminders: stopRinging). It no longer waits for the JavaScript: when that
 * cannot load or start (a dev build away from its computer, real phone 2026.12.03 - it rang on
 * after "Уусан"; a JS error) the sound still stops (H40). As from the app, the reminder is not
 * given back: the app answers it. Found by Expo autolinking (a *Package.kt implementing Package).
 */
class DoseAlarmPackage : Package {
  override fun createReactActivityLifecycleListeners(
    activityContext: Context,
  ): List<ReactActivityLifecycleListener> = listOf(StopOnOpen)

  private object StopOnOpen : ReactActivityLifecycleListener {
    override fun onResume(activity: Activity) {
      val context = activity.applicationContext
      if (DoseAlarmService.isRinging()) {
        DoseAlarmService.stop(context)
      } else {
        // nothing rings: no service is started for nothing; a loud fallback goes, as from the app
        DoseAlarmFallback.cancel(context)
      }
    }
  }
}
