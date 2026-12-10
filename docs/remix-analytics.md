# Remix analytics

The production editor sends these events to the existing Google Analytics 4 property. One import means one successfully decoded sample or file. The first preview, first choice and preview-to-export events fire once per import.

| Metric | Calculation |
| --- | --- |
| Import to first preview | Average event value in milliseconds for remix_first_preview. Timing starts at selection and ends when a remix starts playing. |
| Import to first export | Average event value in milliseconds for remix_version_chosen. The first initiated download after successful processing serves as the proxy for choosing a version. |
| Preview to export conversion | Count of remix_preview_to_export divided by remix_first_preview for the same window. The former fires on the first successful export after a preview. Its event value is the elapsed time in milliseconds. |
| Preset use | Count of remix_preset_applied by remix_preset, including saved presets. |
| Clip and comparison adoption | Divide each of remix_clip_selected, remix_loop_enabled and remix_compare_switch by remix_import. The comparison event fires on the first switch between A and B. |
| Export reliability | Compare remix_export_started, remix_export_success and remix_export_failed by format and scope. A closed tab can leave a start without an outcome. |
| Single-pass clip auditions | Count of remix_clip_play_once. Fires on each press of Play clip once. |
| Extra version use | Count remix_version_added by slot, from C through H. |
| Studio batch exports | Compare remix_batch_export_started, remix_batch_export_success and remix_batch_export_failed by format and scope. Event value is the number of selected versions. |

Register event-scoped custom dimensions in GA4 for remix_source, remix_variant, remix_preset, export_format and export_scope to break down results. Use Event name, Event count and Event value for the basic measures. A user can create multiple imports. These ratios measure imports and can be approximate when an edit crosses the reporting window. Keep QA activity out of conversion reports.

A download is counted when the browser is instructed to save a processed file. The event does not confirm that the file was kept or that the user was satisfied. Audio, filenames, account data and precise clip positions are excluded from these events.
