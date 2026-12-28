package expo.modules.homewidget

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class HomeWidgetModule : Module() {
  private val context get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("HomeWidget")

    AsyncFunction("save") { spentByDay: Map<String, Double> ->
      Spent.save(context, spentByDay.mapValues { it.value.toLong() })
      SpentWidget.refresh(context)
    }

    AsyncFunction("add") {
      val widgets = AppWidgetManager.getInstance(context)
      widgets.isRequestPinAppWidgetSupported && widgets.requestPinAppWidget(ComponentName(context, SpentWidget::class.java), null, null)
    }
  }
}
