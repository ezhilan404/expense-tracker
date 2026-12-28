package expo.modules.homewidget

import android.content.Context
import org.json.JSONObject
import java.text.NumberFormat
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale

/** What a card shows. */
class Card(val label: String, val amount: String, val note: String, val background: Int)

/** Spending by day, in paise, kept outside the database so the widget works while the app is closed. */
object Spent {
  private fun store(context: Context) = context.getSharedPreferences("home_widget", Context.MODE_PRIVATE)

  fun save(context: Context, everyday: Map<String, Long>, bills: Map<String, Long>) {
    store(context).edit().putString("everyday", JSONObject(everyday).toString()).putString("bills", JSONObject(bills).toString()).apply()
  }

  /** Added up for today's week (Monday to Sunday) and month each time, so both start again on their own. */
  fun cards(context: Context): List<Card> {
    fun read(key: String) = JSONObject(store(context).getString(key, null) ?: "{}")
    val everyday = read("everyday")
    val bills = read("bills")
    val iso = SimpleDateFormat("yyyy-MM-dd", Locale.US)
    val short = SimpleDateFormat("d MMM", Locale.ENGLISH)
    val monday = Calendar.getInstance().apply { add(Calendar.DAY_OF_MONTH, -((get(Calendar.DAY_OF_WEEK) + 5) % 7)) }
    val sunday = (monday.clone() as Calendar).apply { add(Calendar.DAY_OF_MONTH, 6) }
    val month = SimpleDateFormat("yyyy-MM", Locale.US).format(Calendar.getInstance().time)
    val week = iso.format(monday.time)..iso.format(sunday.time)

    fun total(days: JSONObject, wanted: (String) -> Boolean) = days.keys().asSequence().filter(wanted).sumOf { days.getLong(it) }
    val weekBills = total(bills) { it in week }
    val monthBills = total(bills) { it.startsWith(month) }
    val monthName = SimpleDateFormat("MMMM", Locale.ENGLISH).format(Calendar.getInstance().time)
    return listOf(
      Card("Spent this week", rupees(total(everyday) { it in week }), if (weekBills > 0) "${rupees(weekBills)} in bills not counted" else "${short.format(monday.time)} to ${short.format(sunday.time)}", R.drawable.card_week),
      Card("Spent this month", rupees(total(everyday) { it.startsWith(month) } + monthBills), if (monthBills > 0) "$monthName, with bills" else monthName, R.drawable.card_month),
    )
  }

  private fun rupees(paise: Long) = "₹" + NumberFormat.getIntegerInstance(Locale("en", "IN")).format(Math.round(paise / 100.0))
}
