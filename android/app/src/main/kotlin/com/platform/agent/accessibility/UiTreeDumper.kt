package com.platform.agent.accessibility

import android.graphics.Rect
import android.view.accessibility.AccessibilityNodeInfo
import org.json.JSONArray
import org.json.JSONObject

/**
 * Serializes the accessibility node tree for operator-side visual inspection.
 * Depth and node caps keep payloads bounded.
 *
 * Contract: response always includes:
 *  - ok: Boolean
 *  - tree: JSONObject (root node) when ok
 *  - node_count, max_nodes, max_depth
 *  - truncated: Boolean (true when node/depth caps stopped the walk)
 *  - captured_at_ms: Long
 */
object UiTreeDumper {
    private const val DEFAULT_MAX_DEPTH = 12
    private const val DEFAULT_MAX_NODES = 400

    fun dump(
        root: AccessibilityNodeInfo?,
        maxDepth: Int = DEFAULT_MAX_DEPTH,
        maxNodes: Int = DEFAULT_MAX_NODES,
        includeBounds: Boolean = true,
        onlyVisible: Boolean = false,
    ): JSONObject {
        if (root == null) {
            return JSONObject()
                .put("ok", false)
                .put("error", "no_root_window")
                .put("hint", "Accessibility service may be off or no active window")
        }
        var nodeCount = 0
        var hitNodeCap = false
        var hitDepthCap = false

        fun walk(node: AccessibilityNodeInfo, depth: Int): JSONObject? {
            if (nodeCount >= maxNodes) {
                hitNodeCap = true
                return null
            }
            if (onlyVisible && !node.isVisibleToUser) {
                // still walk children in case of partial visibility quirks
            }
            nodeCount++
            val obj = JSONObject()
            obj.put("depth", depth)
            obj.put("class", node.className?.toString() ?: "")
            obj.put("text", node.text?.toString() ?: "")
            obj.put("desc", node.contentDescription?.toString() ?: "")
            obj.put("viewId", node.viewIdResourceName ?: "")
            obj.put("pkg", node.packageName?.toString() ?: "")
            obj.put("clickable", node.isClickable)
            obj.put("longClickable", node.isLongClickable)
            obj.put("editable", node.isEditable)
            obj.put("focusable", node.isFocusable)
            obj.put("focused", node.isFocused)
            obj.put("scrollable", node.isScrollable)
            obj.put("checked", node.isChecked)
            obj.put("enabled", node.isEnabled)
            obj.put("selected", node.isSelected)
            obj.put("password", node.isPassword)
            obj.put("visible", node.isVisibleToUser)
            if (includeBounds) {
                val r = Rect()
                node.getBoundsInScreen(r)
                obj.put(
                    "bounds",
                    JSONObject()
                        .put("l", r.left)
                        .put("t", r.top)
                        .put("r", r.right)
                        .put("b", r.bottom)
                        .put("w", r.width())
                        .put("h", r.height())
                )
            }
            if (depth < maxDepth) {
                val children = JSONArray()
                for (i in 0 until node.childCount) {
                    if (nodeCount >= maxNodes) {
                        hitNodeCap = true
                        break
                    }
                    val child = node.getChild(i) ?: continue
                    try {
                        val childObj = walk(child, depth + 1)
                        if (childObj != null) children.put(childObj)
                    } finally {
                        try {
                            child.recycle()
                        } catch (_: Exception) {
                        }
                    }
                }
                if (children.length() > 0) obj.put("children", children)
            } else if (node.childCount > 0) {
                hitDepthCap = true
            }
            return obj
        }

        val tree = walk(root, 0) ?: JSONObject()
        val truncated = hitNodeCap || hitDepthCap || nodeCount >= maxNodes

        return JSONObject()
            .put("ok", true)
            .put("tree", tree)
            .put("node_count", nodeCount)
            .put("max_nodes", maxNodes)
            .put("max_depth", maxDepth)
            .put("truncated", truncated)
            .put("captured_at_ms", System.currentTimeMillis())
    }
}
