package com.openclaw.companion;

import android.accessibilityservice.AccessibilityService;
import android.accessibilityservice.GestureDescription;
import android.graphics.Path;
import android.graphics.Rect;
import android.util.Log;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.IOException;
import java.util.Map;

import fi.iki.elonen.NanoHTTPD;

public class ClawAccessibilityService extends AccessibilityService {

    private static final String TAG = "CellClawCompanion";
    private ClawHttpServer server;

    @Override
    public void onServiceConnected() {
        super.onServiceConnected();
        Log.i(TAG, "Accessibility Service Connected!");
        try {
            server = new ClawHttpServer(8080);
            server.start(NanoHTTPD.SOCKET_READ_TIMEOUT, false);
            Log.i(TAG, "HTTP Server started on port 8080");
        } catch (IOException e) {
            Log.e(TAG, "Could not start server", e);
        }
    }

    @Override
    public void onAccessibilityEvent(AccessibilityEvent event) {
        // No necesitamos escuchar eventos constantemente
    }

    @Override
    public void onInterrupt() {
        Log.i(TAG, "Service interrupted");
    }

    @Override
    public boolean onUnbind(android.content.Intent intent) {
        if (server != null) {
            server.stop();
        }
        return super.onUnbind(intent);
    }

    // ── HTTP Server Inner Class ──
    private class ClawHttpServer extends NanoHTTPD {
        public ClawHttpServer(int port) {
            super(port);
        }

        @Override
        public Response serve(IHTTPSession session) {
            String uri = session.getUri();
            Method method = session.getMethod();

            if ("/ping".equals(uri)) {
                return newFixedLengthResponse(Response.Status.OK, "application/json", "{\"status\":\"ok\"}");
            }
            
            if ("/dump".equals(uri)) {
                try {
                    AccessibilityNodeInfo root = getRootInActiveWindow();
                    if (root == null) {
                        return newFixedLengthResponse(Response.Status.INTERNAL_ERROR, "application/json", "{\"error\":\"No root window\"}");
                    }
                    JSONArray arr = new JSONArray();
                    traverseNode(root, arr);
                    root.recycle();
                    return newFixedLengthResponse(Response.Status.OK, "application/json", arr.toString());
                } catch (Exception e) {
                    return newFixedLengthResponse(Response.Status.INTERNAL_ERROR, "application/json", "{\"error\":\"" + e.getMessage() + "\"}");
                }
            }

            if ("/action".equals(uri) && Method.POST.equals(method)) {
                try {
                    final java.util.HashMap<String, String> map = new java.util.HashMap<>();
                    session.parseBody(map);
                    String postData = map.get("postData");
                    JSONObject json = new JSONObject(postData);
                    
                    String type = json.optString("type");
                    if ("tap".equals(type)) {
                        int x = json.getInt("x");
                        int y = json.getInt("y");
                        boolean ok = performTap(x, y);
                        return newFixedLengthResponse(Response.Status.OK, "application/json", "{\"success\":" + ok + "}");
                    } else if ("swipe".equals(type)) {
                        int x1 = json.getInt("x1");
                        int y1 = json.getInt("y1");
                        int x2 = json.getInt("x2");
                        int y2 = json.getInt("y2");
                        int duration = json.optInt("duration", 300);
                        boolean ok = performSwipe(x1, y1, x2, y2, duration);
                        return newFixedLengthResponse(Response.Status.OK, "application/json", "{\"success\":" + ok + "}");
                    } else if ("back".equals(type)) {
                        boolean ok = performGlobalAction(AccessibilityService.GLOBAL_ACTION_BACK);
                        return newFixedLengthResponse(Response.Status.OK, "application/json", "{\"success\":" + ok + "}");
                    } else if ("home".equals(type)) {
                        boolean ok = performGlobalAction(AccessibilityService.GLOBAL_ACTION_HOME);
                        return newFixedLengthResponse(Response.Status.OK, "application/json", "{\"success\":" + ok + "}");
                    }
                    
                    return newFixedLengthResponse(Response.Status.BAD_REQUEST, "application/json", "{\"error\":\"Unknown action type\"}");
                } catch (Exception e) {
                    return newFixedLengthResponse(Response.Status.INTERNAL_ERROR, "application/json", "{\"error\":\"" + e.getMessage() + "\"}");
                }
            }

            return newFixedLengthResponse(Response.Status.NOT_FOUND, "application/json", "{\"error\":\"Not found\"}");
        }

        private void traverseNode(AccessibilityNodeInfo node, JSONArray result) {
            if (node == null) return;

            CharSequence text = node.getText();
            CharSequence desc = node.getContentDescription();
            String display = text != null ? text.toString() : (desc != null ? desc.toString() : null);

            if (display != null && !display.trim().isEmpty()) {
                try {
                    JSONObject obj = new JSONObject();
                    obj.put("text", display);
                    obj.put("clickable", node.isClickable());
                    
                    Rect bounds = new Rect();
                    node.getBoundsInScreen(bounds);
                    
                    JSONObject center = new JSONObject();
                    center.put("x", bounds.centerX());
                    center.put("y", bounds.centerY());
                    obj.put("center", center);
                    
                    result.put(obj);
                } catch (Exception ignored) {}
            }

            for (int i = 0; i < node.getChildCount(); i++) {
                AccessibilityNodeInfo child = node.getChild(i);
                traverseNode(child, result);
                if (child != null) child.recycle();
            }
        }

        private boolean performTap(int x, int y) {
            Path path = new Path();
            path.moveTo(x, y);
            GestureDescription.Builder builder = new GestureDescription.Builder();
            GestureDescription.StrokeDescription stroke = new GestureDescription.StrokeDescription(path, 0, 100);
            builder.addStroke(stroke);
            return dispatchGesture(builder.build(), null, null);
        }

        private boolean performSwipe(int x1, int y1, int x2, int y2, int duration) {
            Path path = new Path();
            path.moveTo(x1, y1);
            path.lineTo(x2, y2);
            GestureDescription.Builder builder = new GestureDescription.Builder();
            GestureDescription.StrokeDescription stroke = new GestureDescription.StrokeDescription(path, 0, duration);
            builder.addStroke(stroke);
            return dispatchGesture(builder.build(), null, null);
        }
    }
}
