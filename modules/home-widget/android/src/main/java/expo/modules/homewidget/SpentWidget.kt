package expo.modules.homewidget

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.widget.RemoteViews
import android.widget.RemoteViewsService
import java.util.Calendar

/** The two cards on the home screen. */
class SpentWidget : AppWidgetProvider() {
  override fun onReceive(context: Context, intent: Intent) {
    when (intent.action) {
      Intent.ACTION_TIME_CHANGED, Intent.ACTION_TIMEZONE_CHANGED, NEW_DAY -> refresh(context)
      else -> super.onReceive(context, intent)
    }
  }

  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) = refresh(context)

  companion object {
    private const val NEW_DAY = "expo.modules.homewidget.NEW_DAY"

    fun refresh(context: Context) {
      val manager = AppWidgetManager.getInstance(context)
      val ids = manager.getAppWidgetIds(ComponentName(context, SpentWidget::class.java))
      if (ids.isEmpty()) return
      for (id in ids) {
        val views = RemoteViews(context.packageName, R.layout.widget)
        views.setRemoteAdapter(R.id.cards, Intent(context, SpentCards::class.java))
        views.setPendingIntentTemplate(R.id.cards, openApp(context))
        manager.updateAppWidget(id, views)
      }
      manager.notifyAppWidgetViewDataChanged(ids, R.id.cards)
      wakeAtMidnight(context)
    }

    /** Each part of a card fills in where it leads, so this has to stay changeable. It can only open this app. */
    private fun openApp(context: Context): PendingIntent {
      val app = context.packageManager.getLaunchIntentForPackage(context.packageName)
      val intent = Intent(Intent.ACTION_VIEW).setComponent(app?.component).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      val mutable = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0
      return PendingIntent.getActivity(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT or mutable)
    }

    /** Doesn't wake a sleeping phone: it runs the next time the phone is used. */
    private fun wakeAtMidnight(context: Context) {
      val midnight = Calendar.getInstance().apply {
        add(Calendar.DAY_OF_MONTH, 1)
        set(Calendar.HOUR_OF_DAY, 0); set(Calendar.MINUTE, 0); set(Calendar.SECOND, 5)
      }
      val again = PendingIntent.getBroadcast(context, 1, Intent(context, SpentWidget::class.java).setAction(NEW_DAY), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
      (context.getSystemService(Context.ALARM_SERVICE) as AlarmManager).set(AlarmManager.RTC, midnight.timeInMillis, again)
    }
  }
}

/** Hands the cards to the home screen, which draws them. */
class SpentCards : RemoteViewsService() {
  override fun onGetViewFactory(intent: Intent): RemoteViewsFactory = Factory(applicationContext)

  private class Factory(private val context: Context) : RemoteViewsFactory {
    private var cards = emptyList<Card>()

    override fun onCreate() = Unit
    override fun onDestroy() = Unit
    override fun onDataSetChanged() { cards = Spent.cards(context) }
    override fun getCount() = cards.size
    override fun getViewTypeCount() = 1
    override fun getItemId(position: Int) = position.toLong()
    override fun hasStableIds() = true
    override fun getLoadingView(): RemoteViews? = null

    override fun getViewAt(position: Int): RemoteViews? {
      val card = cards.getOrNull(position) ?: return null
      return RemoteViews(context.packageName, R.layout.card).apply {
        setInt(R.id.card, "setBackgroundResource", card.background)
        setTextViewText(R.id.label, card.label)
        setTextViewText(R.id.amount, card.amount)
        setTextViewText(R.id.dates, card.dates)
        setOnClickFillInIntent(R.id.card, Intent().setData(Uri.parse("expensetracker://insights")))
        setOnClickFillInIntent(R.id.add, Intent().setData(Uri.parse("expensetracker://spend")))
      }
    }
  }
}
