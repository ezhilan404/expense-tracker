# The PDF library looks some of its classes up by name, such as the ones that open locked files.
-keep class com.tom_roush.** { *; }
# Only needed for JPEG 2000 pictures, which reading text never opens.
-dontwarn com.gemalto.jp2.**
