package expo.modules.statementreader

import android.net.Uri
import com.tom_roush.pdfbox.android.PDFBoxResourceLoader
import com.tom_roush.pdfbox.pdmodel.PDDocument
import com.tom_roush.pdfbox.pdmodel.encryption.InvalidPasswordException
import com.tom_roush.pdfbox.text.PDFTextStripper
import com.tom_roush.pdfbox.text.TextPosition
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class StatementReaderModule : Module() {
  private val context get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("StatementReader")

    AsyncFunction("read") { uri: String, password: String ->
      PDFBoxResourceLoader.init(context)
      val input = context.contentResolver.openInputStream(Uri.parse(uri)) ?: throw CodedException("ERR_FILE", "The file could not be opened.", null)
      input.use {
        try {
          PDDocument.load(it, password).use { pdf -> Words().read(pdf) }
        } catch (e: InvalidPasswordException) {
          throw CodedException("ERR_PASSWORD", "The file needs its password.", e)
        }
      }
    }
  }
}

/** Collects every word with its place on the page, which is what shows the table's columns. */
private class Words : PDFTextStripper() {
  private val words = mutableListOf<Map<String, Any>>()

  init {
    sortByPosition = true
    setSuppressDuplicateOverlappingText(true)
  }

  fun read(pdf: PDDocument): List<Map<String, Any>> {
    getText(pdf)
    return words
  }

  override fun writeString(text: String, positions: MutableList<TextPosition>) {
    if (text.isBlank() || positions.isEmpty()) return
    val first = positions.first()
    val last = positions.last()
    words.add(mapOf("page" to currentPageNo, "x" to first.xDirAdj, "right" to last.xDirAdj + last.widthDirAdj, "y" to first.yDirAdj, "text" to text.trim()))
  }
}
