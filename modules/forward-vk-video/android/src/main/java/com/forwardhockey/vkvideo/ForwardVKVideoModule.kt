package com.forwardhockey.vkvideo

import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class ForwardVKVideoModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("ForwardVKVideo")

    AsyncFunction("open") { url: String ->
      val activity = appContext.currentActivity
      val uri = Uri.parse(url)
      if (activity == null || uri.scheme != "https" || uri.host != "vkvideo.ru") {
        false
      } else {
        val intent = Intent(Intent.ACTION_VIEW, uri).apply {
          addCategory(Intent.CATEGORY_BROWSABLE)
          setPackage("com.vk.vkvideo")
        }
        try {
          activity.startActivity(intent)
          true
        } catch (_: ActivityNotFoundException) {
          false
        }
      }
    }.runOnQueue(Queues.MAIN)
  }
}
