//! Window dragging from web content on macOS.
//!
//! macOS starts a window drag only from the mouse-down event that began it.
//! Tauri's `data-tauri-drag-region` asks for the drag over async IPC, and by
//! then the current event is a later one, so the drag often fails ("Window
//! move completed without beginning"). Here a local event monitor sees each
//! mouse-down before the web view does. When the click is inside a region
//! that the frontend registered, the monitor starts the drag (or zooms on a
//! double-click) with that exact event.

use std::sync::{Arc, Mutex};

/// A rectangle in web content coordinates (CSS pixels, origin top-left).
#[derive(Clone, Copy, serde::Deserialize)]
pub struct Rect {
    x: f64,
    y: f64,
    w: f64,
    h: f64,
}

impl Rect {
    fn contains(&self, x: f64, y: f64) -> bool {
        x >= self.x && x < self.x + self.w && y >= self.y && y < self.y + self.h
    }
}

/// Drag regions, and the interactive areas inside them that do not drag.
#[derive(Default)]
pub struct Regions {
    drag: Vec<Rect>,
    exclude: Vec<Rect>,
}

impl Regions {
    #[cfg_attr(not(target_os = "macos"), allow(dead_code))]
    fn hit(&self, x: f64, y: f64) -> bool {
        self.drag.iter().any(|r| r.contains(x, y)) && !self.exclude.iter().any(|r| r.contains(x, y))
    }
}

#[derive(Default, Clone)]
pub struct DragState(Arc<Mutex<Regions>>);

#[tauri::command]
pub fn set_drag_regions(state: tauri::State<'_, DragState>, drag: Vec<Rect>, exclude: Vec<Rect>) {
    if let Ok(mut regions) = state.0.lock() {
        regions.drag = drag;
        regions.exclude = exclude;
    }
}

#[cfg(target_os = "macos")]
pub fn install(window: &tauri::WebviewWindow, state: DragState) -> tauri::Result<()> {
    use block2::RcBlock;
    use objc2::rc::Retained;
    use objc2_app_kit::{NSEvent, NSEventMask, NSEventType, NSWindow};
    use std::ptr::NonNull;

    let ns_window = window.ns_window()? as *mut NSWindow;
    // SAFETY: Tauri returns a valid NSWindow pointer for a live window.
    let Some(ns_window) = (unsafe { Retained::retain(ns_window) }) else {
        return Ok(());
    };
    let window_number = ns_window.windowNumber();

    let handler = RcBlock::new(move |event: NonNull<NSEvent>| -> *mut NSEvent {
        // SAFETY: AppKit passes a valid event for the duration of the call.
        let ev = unsafe { event.as_ref() };
        if ev.r#type() != NSEventType::LeftMouseDown || ev.windowNumber() != window_number {
            return event.as_ptr();
        }
        let Some(view) = ns_window.contentView() else {
            return event.as_ptr();
        };
        // AppKit window coordinates have their origin at the bottom left.
        let point = ev.locationInWindow();
        let x = point.x;
        let y = view.frame().size.height - point.y;

        let hit = state.0.lock().map(|r| r.hit(x, y)).unwrap_or(false);
        if !hit {
            return event.as_ptr();
        }
        if ev.clickCount() == 2 {
            ns_window.performZoom(None);
        } else {
            ns_window.performWindowDragWithEvent(ev);
        }
        // The web view does not see a click that moved the window.
        std::ptr::null_mut()
    });

    // SAFETY: the handler returns the event or null, as AppKit requires.
    let monitor = unsafe { NSEvent::addLocalMonitorForEventsMatchingMask_handler(NSEventMask::LeftMouseDown, &handler) };
    // The monitor lives as long as the app.
    std::mem::forget(monitor);
    Ok(())
}

#[cfg(not(target_os = "macos"))]
pub fn install(_window: &tauri::WebviewWindow, _state: DragState) -> tauri::Result<()> {
    // Other platforms use native window decorations.
    Ok(())
}
