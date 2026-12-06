// CatEacc/android-remote | https://github.com/CatEacc/android-remote | Channel: https://t.me/CatCryptoMaster
/**
 * android-remote Built-in Model Context Protocol (MCP) Server
 * Implements JSON-RPC 2.0 (2024-11-05) over Streamable HTTP (/mcp) and stdio.
 */

export const MCP_TOOLS = [
  {
    name: "list_devices",
    description: "List all online Android devices connected to android-remote (USB ADB, Wireless ADB, or Demo).",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "screenshot",
    description: "Capture the current screen of an Android device (or its headless virtual display) as a PNG image.",
    inputSchema: {
      type: "object",
      properties: {
        device_id: { type: "string", description: "Target device ID (optional if only one device is online)." },
      },
      additionalProperties: false,
    },
  },
  {
    name: "tap",
    description: "Tap at (x, y) pixel coordinates on the target Android device screen.",
    inputSchema: {
      type: "object",
      properties: {
        device_id: { type: "string" },
        x: { type: "number", description: "X pixel coordinate" },
        y: { type: "number", description: "Y pixel coordinate" },
      },
      required: ["x", "y"],
      additionalProperties: false,
    },
  },
  {
    name: "swipe",
    description: "Swipe from (x1, y1) to (x2, y2) on the target Android device screen.",
    inputSchema: {
      type: "object",
      properties: {
        device_id: { type: "string" },
        x1: { type: "number" },
        y1: { type: "number" },
        x2: { type: "number" },
        y2: { type: "number" },
        duration_ms: { type: "number", description: "Swipe duration in milliseconds (default 260)" },
      },
      required: ["x1", "y1", "x2", "y2"],
      additionalProperties: false,
    },
  },
  {
    name: "type_text",
    description: "Type text into the currently focused input field on the target Android device.",
    inputSchema: {
      type: "object",
      properties: {
        device_id: { type: "string" },
        text: { type: "string", description: "Text to input" },
      },
      required: ["text"],
      additionalProperties: false,
    },
  },
  {
    name: "press_key",
    description: "Press a hardware or navigation key (HOME, BACK, ENTER, RECENTS, WAKEUP, POWER, DEL).",
    inputSchema: {
      type: "object",
      properties: {
        device_id: { type: "string" },
        key: { type: "string", description: "Key name such as HOME, BACK, ENTER, RECENTS, WAKEUP" },
      },
      required: ["key"],
      additionalProperties: false,
    },
  },
  {
    name: "list_apps",
    description: "List installed third-party app package names on the target Android device.",
    inputSchema: {
      type: "object",
      properties: { device_id: { type: "string" } },
      additionalProperties: false,
    },
  },
  {
    name: "launch_app",
    description: "Launch an Android app by package name (e.g. com.android.settings).",
    inputSchema: {
      type: "object",
      properties: {
        device_id: { type: "string" },
        package_name: { type: "string", description: "Android package name" },
      },
      required: ["package_name"],
      additionalProperties: false,
    },
  },
  {
    name: "dump_ui_tree",
    description: "Inspect the current Android screen accessibility/UI hierarchy via uiautomator, returning exact text, content-desc, resource-id, clickable state, bounds, and center coordinates (cx, cy) for accurate tapping without guessing pixels.",
    inputSchema: {
      type: "object",
      properties: {
        device_id: { type: "string" },
        query: { type: "string", description: "Optional case-insensitive filter on text, desc, or id." },
      },
      additionalProperties: false,
    },
  },
  {
    name: "get_logcat",
    description: "Read recent Android logcat lines for debugging app crashes, network errors, or runtime behavior.",
    inputSchema: {
      type: "object",
      properties: {
        device_id: { type: "string" },
        lines: { type: "number", description: "Number of recent log lines (default 80, max 500)" },
        filter: { type: "string", description: "Optional case-insensitive keyword filter" },
      },
      additionalProperties: false,
    },
  },
];

export async function handleMcpRpc(rpc, controller) {
  const { id, method, params } = rpc || {};

  if (method === "initialize") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: "2024-11-05",
        capabilities: { tools: {} },
        serverInfo: { name: "android-remote-mcp", version: "1.0.0" },
      },
    };
  }

  if (method === "notifications/initialized") {
    return null;
  }

  if (method === "tools/list") {
    return { jsonrpc: "2.0", id, result: { tools: MCP_TOOLS } };
  }

  if (method === "tools/call") {
    const toolName = params?.name;
    const args = params?.arguments || {};
    try {
      const content = await executeTool(toolName, args, controller);
      return { jsonrpc: "2.0", id, result: { content, isError: false } };
    } catch (err) {
      return {
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: `Error executing ${toolName}: ${err?.message || String(err)}` }],
          isError: true,
        },
      };
    }
  }

  return {
    jsonrpc: "2.0",
    id: id ?? null,
    error: { code: -32601, message: `Method not found: ${method}` },
  };
}

async function executeTool(name, args, controller) {
  if (name === "list_devices") {
    const devices = await controller.listDevices();
    return [{ type: "text", text: JSON.stringify(devices, null, 2) }];
  }

  const deviceId = await controller.resolveDeviceId(args.device_id);

  if (name === "screenshot") {
    const { buffer, mimeType } = await controller.screenshot(deviceId);
    return [
      { type: "image", data: buffer.toString("base64"), mimeType },
      { type: "text", text: `Captured frame from device ${deviceId} (${buffer.length} bytes).` },
    ];
  }
  if (name === "tap") {
    await controller.tap(deviceId, args.x, args.y);
    return [{ type: "text", text: `Tapped (${args.x}, ${args.y}) on ${deviceId}.` }];
  }
  if (name === "swipe") {
    await controller.swipe(deviceId, args.x1, args.y1, args.x2, args.y2, args.duration_ms ?? 260);
    return [{ type: "text", text: `Swiped (${args.x1},${args.y1}) -> (${args.x2},${args.y2}) on ${deviceId}.` }];
  }
  if (name === "type_text") {
    await controller.typeText(deviceId, args.text);
    return [{ type: "text", text: `Typed text into ${deviceId}.` }];
  }
  if (name === "press_key") {
    await controller.pressKey(deviceId, args.key);
    return [{ type: "text", text: `Pressed ${args.key} on ${deviceId}.` }];
  }
  if (name === "list_apps") {
    const apps = await controller.listApps(deviceId);
    const compact = apps.map((a) =>
      typeof a === "string" ? { packageName: a } : { packageName: a.packageName, label: a.label || a.packageName }
    );
    return [{ type: "text", text: JSON.stringify(compact, null, 2) }];
  }
  if (name === "launch_app") {
    await controller.launchApp(deviceId, args.package_name);
    return [{ type: "text", text: `Launched ${args.package_name} on ${deviceId}.` }];
  }
  if (name === "dump_ui_tree") {
    let nodes = await controller.dumpUiTree(deviceId);
    if (args.query) {
      const q = String(args.query).toLowerCase();
      nodes = nodes.filter(
        (n) =>
          (n.text || "").toLowerCase().includes(q) ||
          (n.desc || "").toLowerCase().includes(q) ||
          (n.id || "").toLowerCase().includes(q)
      );
    }
    return [{ type: "text", text: JSON.stringify({ count: nodes.length, nodes: nodes.slice(0, 120) }, null, 2) }];
  }
  if (name === "get_logcat") {
    const out = await controller.getLogcat(deviceId, { lines: args.lines ?? 80, filter: args.filter || "" });
    return [{ type: "text", text: out || "(empty logcat)" }];
  }
  throw new Error(`Unknown tool: ${name}`);
}
