import * as http from 'http';
import * as url from 'url';
import { v4 as uuidv4 } from 'uuid';
import { MCPServerSettings, ServerStatus, MCPClient, ToolDefinition } from './types';
import { SceneTools } from './tools/scene-tools';
import { NodeTools } from './tools/node-tools';
import { ComponentTools } from './tools/component-tools';
import { PrefabTools } from './tools/prefab-tools';
import { ProjectTools } from './tools/project-tools';
import { DebugTools } from './tools/debug-tools';
import { PreferencesTools } from './tools/preferences-tools';
import { ServerTools } from './tools/server-tools';
import { BroadcastTools } from './tools/broadcast-tools';
import { SceneAdvancedTools } from './tools/scene-advanced-tools';
import { SceneViewTools } from './tools/scene-view-tools';
import { ReferenceImageTools } from './tools/reference-image-tools';
import { AssetAdvancedTools } from './tools/asset-advanced-tools';
import { ValidationTools } from './tools/validation-tools';

export class MCPServer {
    private settings: MCPServerSettings;
    private httpServer: http.Server | null = null;
    private clients: Map<string, MCPClient> = new Map();
    private httpSessions: Map<string, MCPClient> = new Map();
    private sseClients: Map<string, http.ServerResponse> = new Map();
    private tools: Record<string, any> = {};
    private toolsList: ToolDefinition[] = [];
    private enabledTools: any[] = []; // 存储启用的工具列表

    constructor(settings: MCPServerSettings) {
        this.settings = settings;
        this.initializeTools();
    }

    private initializeTools(): void {
        try {
            console.log('[MCPServer] Initializing tools...');
            this.tools.scene = new SceneTools();
            this.tools.node = new NodeTools();
            this.tools.component = new ComponentTools();
            this.tools.prefab = new PrefabTools();
            this.tools.project = new ProjectTools();
            this.tools.debug = new DebugTools();
            this.tools.preferences = new PreferencesTools();
            this.tools.server = new ServerTools();
            this.tools.broadcast = new BroadcastTools();
            this.tools.sceneAdvanced = new SceneAdvancedTools();
            this.tools.sceneView = new SceneViewTools();
            this.tools.referenceImage = new ReferenceImageTools();
            this.tools.assetAdvanced = new AssetAdvancedTools();
            this.tools.validation = new ValidationTools();
            console.log('[MCPServer] Tools initialized successfully');
        } catch (error) {
            console.error('[MCPServer] Error initializing tools:', error);
            throw error;
        }
    }

    public async start(): Promise<void> {
        if (this.httpServer) {
            console.log('[MCPServer] Server is already running');
            return;
        }

        try {
            console.log(`[MCPServer] Starting HTTP server on port ${this.settings.port}...`);
            this.httpServer = http.createServer(this.handleHttpRequest.bind(this));
            // Keep SSE transport stable for long-lived streams.
            this.httpServer.requestTimeout = 0;
            this.httpServer.headersTimeout = 0;
            this.httpServer.keepAliveTimeout = 0;

            await new Promise<void>((resolve, reject) => {
                // Listen on all interfaces so WSL/host-network clients can reach the server directly.
                this.httpServer!.listen(this.settings.port, '0.0.0.0', () => {
                    console.log(`[MCPServer] ✅ HTTP server started successfully on port ${this.settings.port} (all interfaces)`);
                    console.log(`[MCPServer] Health check: http://127.0.0.1:${this.settings.port}/health`);
                    console.log(`[MCPServer] MCP endpoint: http://127.0.0.1:${this.settings.port}/mcp`);
                    resolve();
                });
                this.httpServer!.on('error', (err: any) => {
                    console.error('[MCPServer] ❌ Failed to start server:', err);
                    if (err.code === 'EADDRINUSE') {
                        console.error(`[MCPServer] Port ${this.settings.port} is already in use. Please change the port in settings.`);
                    }
                    reject(err);
                });
            });

            this.setupTools();
            console.log('[MCPServer] 🚀 MCP Server is ready for connections');
        } catch (error) {
            console.error('[MCPServer] ❌ Failed to start server:', error);
            throw error;
        }
    }

    private setupTools(): void {
        this.toolsList = [];
        
        // 如果没有启用工具配置，返回所有工具
        if (!this.enabledTools || this.enabledTools.length === 0) {
            for (const [category, toolSet] of Object.entries(this.tools)) {
                const tools = toolSet.getTools();
                for (const tool of tools) {
                    this.toolsList.push({
                        name: `${category}_${tool.name}`,
                        description: tool.description,
                        inputSchema: tool.inputSchema
                    });
                }
            }
        } else {
            // 根据启用的工具配置过滤
            const enabledToolNames = new Set(this.enabledTools.map(tool => `${tool.category}_${tool.name}`));
            
            for (const [category, toolSet] of Object.entries(this.tools)) {
                const tools = toolSet.getTools();
                for (const tool of tools) {
                    const toolName = `${category}_${tool.name}`;
                    if (enabledToolNames.has(toolName)) {
                        this.toolsList.push({
                            name: toolName,
                            description: tool.description,
                            inputSchema: tool.inputSchema
                        });
                    }
                }
            }
        }
        
        console.log(`[MCPServer] Setup tools: ${this.toolsList.length} tools available`);
    }

    public getFilteredTools(enabledTools: any[]): ToolDefinition[] {
        if (!enabledTools || enabledTools.length === 0) {
            return this.toolsList; // 如果没有过滤配置，返回所有工具
        }

        const enabledToolNames = new Set(enabledTools.map(tool => `${tool.category}_${tool.name}`));
        return this.toolsList.filter(tool => enabledToolNames.has(tool.name));
    }

    public async executeToolCall(toolName: string, args: any): Promise<any> {
        const parts = toolName.split('_');
        const category = parts[0];
        const toolMethodName = parts.slice(1).join('_');
        
        if (this.tools[category]) {
            return await this.tools[category].execute(toolMethodName, args);
        }
        
        throw new Error(`Tool ${toolName} not found`);
    }

    public getClients(): MCPClient[] {
        return Array.from(this.clients.values());
    }
    public getAvailableTools(): ToolDefinition[] {
        return this.toolsList;
    }

    public updateEnabledTools(enabledTools: any[]): void {
        console.log(`[MCPServer] Updating enabled tools: ${enabledTools.length} tools`);
        this.enabledTools = enabledTools;
        this.setupTools(); // 重新设置工具列表
    }

    public getSettings(): MCPServerSettings {
        return this.settings;
    }

    private async handleHttpRequest(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
        const parsedUrl = url.parse(req.url || '', true);
        const pathname = parsedUrl.pathname;
        const clientIdFromQuery = typeof parsedUrl.query.clientId === 'string' ? parsedUrl.query.clientId : undefined;
        const clientIdFromHeader = this.getSessionIdFromHeaders(req.headers);
        const clientId = clientIdFromQuery || clientIdFromHeader;
        
        // Set CORS headers
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Mcp-Session-Id, Last-Event-ID');
        res.setHeader('Access-Control-Expose-Headers', 'Mcp-Session-Id');
        
        if (req.method === 'OPTIONS') {
            res.writeHead(200);
            res.end();
            return;
        }
        
        try {
            if (pathname === '/sse' && req.method === 'GET') {
                this.handleSSEConnection(req, res, clientId);
            } else if (pathname === '/mcp' && req.method === 'GET') {
                this.handleSSEConnection(req, res, clientId);
            } else if (pathname === '/mcp' && req.method === 'POST') {
                await this.handleMCPRequest(req, res, clientId, !!clientIdFromQuery);
            } else if (pathname === '/.well-known/mcp-server' && req.method === 'GET') {
                res.setHeader('Content-Type', 'application/json');
                res.writeHead(200);
                res.end(JSON.stringify({
                    name: 'cocos-mcp-server',
                    version: '1.4.0',
                    endpoints: {
                        mcp: '/mcp',
                        sse: '/sse',
                        health: '/health'
                    },
                    transports: ['http', 'sse']
                }));
            } else if (pathname === '/health' && req.method === 'GET') {
                res.setHeader('Content-Type', 'application/json');
                res.writeHead(200);
                res.end(JSON.stringify({ status: 'ok', tools: this.toolsList.length }));
            } else if (pathname?.startsWith('/api/') && req.method === 'POST') {
                res.setHeader('Content-Type', 'application/json');
                await this.handleSimpleAPIRequest(req, res, pathname);
            } else if (pathname === '/api/tools' && req.method === 'GET') {
                res.setHeader('Content-Type', 'application/json');
                res.writeHead(200);
                res.end(JSON.stringify({ tools: this.getSimplifiedToolsList() }));
            } else {
                res.setHeader('Content-Type', 'application/json');
                res.writeHead(404);
                res.end(JSON.stringify({ error: 'Not found' }));
            }
        } catch (error) {
            console.error('HTTP request error:', error);
            res.setHeader('Content-Type', 'application/json');
            res.writeHead(500);
            res.end(JSON.stringify({ error: 'Internal server error' }));
        }
    }
    
    private handleSSEConnection(req: http.IncomingMessage, res: http.ServerResponse, preferredClientId?: string): void {
        const clientId = preferredClientId || uuidv4();
        const now = new Date();

        this.clients.set(clientId, {
            id: clientId,
            lastActivity: now,
            userAgent: req.headers['user-agent']
        });
        this.httpSessions.set(clientId, {
            id: clientId,
            lastActivity: now,
            userAgent: req.headers['user-agent']
        });
        this.sseClients.set(clientId, res);

        res.writeHead(200, {
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache, no-transform',
            Connection: 'keep-alive',
            'X-Accel-Buffering': 'no'
        });
        res.flushHeaders();
        res.write('retry: 3000\n\n');

        // MCP-over-SSE compatible handshake: endpoint event contains POST URL as string.
        // Prefer request host to support proxied or cross-network clients.
        const requestHost = req.headers.host || `127.0.0.1:${this.settings.port}`;
        const endpoint = `http://${requestHost}/mcp?clientId=${clientId}`;
        this.sendSSEEvent(clientId, 'endpoint', endpoint);

        // Keep-alive comment lines are standard for SSE.
        const pingTimer = setInterval(() => {
            if (!this.sseClients.has(clientId)) {
                clearInterval(pingTimer);
                return;
            }
            const stream = this.sseClients.get(clientId);
            if (stream && !stream.writableEnded) {
                stream.write(`: keep-alive ${Date.now()}\n\n`);
            }
        }, 30000);

        const cleanup = () => {
            clearInterval(pingTimer);
            this.sseClients.delete(clientId);
            this.clients.delete(clientId);
        };

        req.on('close', cleanup);
        res.on('close', cleanup);
        res.on('error', cleanup);
    }

    private async handleMCPRequest(
        req: http.IncomingMessage,
        res: http.ServerResponse,
        clientId?: string,
        expectSSEClient: boolean = false
    ): Promise<void> {
        let body = '';
        
        req.on('data', (chunk) => {
            body += chunk.toString();
        });
        
        req.on('end', async () => {
            try {
                // Enhanced JSON parsing with better error handling
                let message;
                try {
                    message = JSON.parse(body);
                } catch (parseError: any) {
                    // Try to fix common JSON issues
                    const fixedBody = this.fixCommonJsonIssues(body);
                    try {
                        message = JSON.parse(fixedBody);
                        console.log('[MCPServer] Fixed JSON parsing issue');
                    } catch (secondError) {
                        throw new Error(`JSON parsing failed: ${parseError.message}. Original body: ${body.substring(0, 500)}...`);
                    }
                }

                const isInitialize = this.isInitializeRequest(message);
                if (clientId) {
                    this.createOrRefreshHttpSession(clientId, req.headers['user-agent']);
                    res.setHeader('Mcp-Session-Id', clientId);
                } else if (isInitialize) {
                    // New clients can start with initialize over HTTP and receive session id in response headers.
                    const newSessionId = this.createOrRefreshHttpSession(undefined, req.headers['user-agent']);
                    res.setHeader('Mcp-Session-Id', newSessionId);
                }

                const response = await this.handleMessage(message);

                // If request is associated with SSE client, push response through SSE.
                if (expectSSEClient && clientId && !this.sseClients.has(clientId)) {
                    res.setHeader('Content-Type', 'application/json');
                    res.writeHead(400);
                    res.end(JSON.stringify({
                        jsonrpc: '2.0',
                        id: this.extractMessageId(message),
                        error: {
                            code: -32001,
                            message: `Unknown SSE clientId: ${clientId}`
                        }
                    }));
                    return;
                }

                if (clientId && this.sseClients.has(clientId)) {
                    const sseClient = this.clients.get(clientId);
                    if (sseClient) {
                        sseClient.lastActivity = new Date();
                    }

                    if (response) {
                        if (Array.isArray(response)) {
                            for (const item of response) {
                                this.sendSSEEvent(clientId, 'message', item);
                            }
                        } else {
                            this.sendSSEEvent(clientId, 'message', response);
                        }
                    }

                    res.setHeader('Content-Type', 'application/json');
                    res.writeHead(202);
                    res.end(JSON.stringify({ accepted: true, via: 'sse', clientId }));
                    return;
                }

                if (!response) {
                    res.writeHead(204);
                    res.end();
                    return;
                }

                res.setHeader('Content-Type', 'application/json');
                res.writeHead(200);
                res.end(JSON.stringify(response));
            } catch (error: any) {
                console.error('Error handling MCP request:', error);
                res.setHeader('Content-Type', 'application/json');
                res.writeHead(400);
                res.end(JSON.stringify({
                    jsonrpc: '2.0',
                    id: null,
                    error: {
                        code: -32700,
                        message: `Parse error: ${error.message}`
                    }
                }));
            }
        });
    }

    private sendSSEEvent(clientId: string, event: string, data: any): void {
        const res = this.sseClients.get(clientId);
        if (!res || res.writableEnded) {
            this.sseClients.delete(clientId);
            this.clients.delete(clientId);
            return;
        }

        res.write(`event: ${event}\n`);
        if (typeof data === 'string') {
            res.write(`data: ${data}\n\n`);
            return;
        }
        res.write(`data: ${JSON.stringify(data)}\n\n`);
    }

    private async handleMessage(message: any): Promise<any | null> {
        if (Array.isArray(message)) {
            if (message.length === 0) {
                return {
                    jsonrpc: '2.0',
                    id: null,
                    error: {
                        code: -32600,
                        message: 'Invalid Request: empty batch'
                    }
                };
            }

            const responses: any[] = [];
            for (const item of message) {
                const response = await this.handleSingleMessage(item);
                if (response) {
                    responses.push(response);
                }
            }

            return responses.length > 0 ? responses : null;
        }

        return this.handleSingleMessage(message);
    }

    private async handleSingleMessage(message: any): Promise<any | null> {
        const id = message?.id;
        const method = message?.method;
        const params = message?.params || {};
        const isNotification = typeof id === 'undefined';

        if (!method || typeof method !== 'string') {
            if (isNotification) {
                return null;
            }
            return {
                jsonrpc: '2.0',
                id: id ?? null,
                error: {
                    code: -32600,
                    message: 'Invalid Request: method is required'
                }
            };
        }

        try {
            let result: any;

            switch (method) {
                case 'initialize':
                    result = {
                        protocolVersion: '2024-11-05',
                        capabilities: {
                            tools: {},
                            resources: {},
                            prompts: {}
                        },
                        serverInfo: {
                            name: 'cocos-mcp-server',
                            version: '1.4.0'
                        }
                    };
                    break;
                case 'notifications/initialized':
                    if (isNotification) {
                        return null;
                    }
                    result = { acknowledged: true };
                    break;
                case 'ping':
                    result = {};
                    break;
                case 'resources/list':
                    result = { resources: [] };
                    break;
                case 'resources/templates/list':
                    result = { resourceTemplates: [] };
                    break;
                case 'prompts/list':
                    result = { prompts: [] };
                    break;
                case 'tools/list':
                    result = { tools: this.getAvailableTools() };
                    break;
                case 'tools/call':
                    const { name, arguments: args } = params;
                    if (!name || typeof name !== 'string') {
                        throw new Error('Invalid tools/call params: "name" is required');
                    }
                    const toolResult = await this.executeToolCall(name, args);
                    result = { content: [{ type: 'text', text: JSON.stringify(toolResult) }] };
                    break;
                default:
                    if (isNotification) {
                        return null;
                    }
                    throw new Error(`Unknown method: ${method}`);
            }

            if (isNotification) {
                return null;
            }

            return {
                jsonrpc: '2.0',
                id,
                result
            };
        } catch (error: any) {
            if (isNotification) {
                return null;
            }

            return {
                jsonrpc: '2.0',
                id,
                error: {
                    code: -32603,
                    message: error.message
                }
            };
        }
    }

    private isInitializeRequest(message: any): boolean {
        if (Array.isArray(message)) {
            return message.some(item => item?.method === 'initialize');
        }
        return message?.method === 'initialize';
    }

    private extractMessageId(message: any): any {
        if (Array.isArray(message)) {
            const requestWithId = message.find(item => typeof item?.id !== 'undefined');
            return requestWithId?.id ?? null;
        }
        return typeof message?.id !== 'undefined' ? message.id : null;
    }

    private getSessionIdFromHeaders(headers: http.IncomingHttpHeaders): string | undefined {
        const raw = headers['mcp-session-id'];
        if (typeof raw === 'string' && raw.trim()) {
            return raw.trim();
        }
        if (Array.isArray(raw) && raw.length > 0 && raw[0].trim()) {
            return raw[0].trim();
        }
        return undefined;
    }

    private createOrRefreshHttpSession(existingClientId?: string, userAgent?: string): string {
        const sessionId = existingClientId || uuidv4();
        this.httpSessions.set(sessionId, {
            id: sessionId,
            lastActivity: new Date(),
            userAgent
        });
        return sessionId;
    }

    private fixCommonJsonIssues(jsonStr: string): string {
        let fixed = jsonStr;
        
        // Fix common escape character issues
        fixed = fixed
            // Fix unescaped quotes in strings
            .replace(/([^\\])"([^"]*[^\\])"([^,}\]:])/g, '$1\\"$2\\"$3')
            // Fix unescaped backslashes
            .replace(/([^\\])\\([^"\\\/bfnrt])/g, '$1\\\\$2')
            // Fix trailing commas
            .replace(/,(\s*[}\]])/g, '$1')
            // Fix single quotes (should be double quotes)
            .replace(/'/g, '"')
            // Fix common control characters
            .replace(/\n/g, '\\n')
            .replace(/\r/g, '\\r')
            .replace(/\t/g, '\\t');
        
        return fixed;
    }

    public stop(): void {
        if (this.httpServer) {
            this.httpServer.close();
            this.httpServer = null;
            console.log('[MCPServer] HTTP server stopped');
        }

        for (const res of this.sseClients.values()) {
            if (!res.writableEnded) {
                res.end();
            }
        }
        this.sseClients.clear();
        this.clients.clear();
        this.httpSessions.clear();
    }

    public getStatus(): ServerStatus {
        const activeSessionIds = new Set<string>([
            ...Array.from(this.httpSessions.keys()),
            ...Array.from(this.sseClients.keys())
        ]);

        return {
            running: !!this.httpServer,
            port: this.settings.port,
            clients: activeSessionIds.size
        };
    }

    private async handleSimpleAPIRequest(req: http.IncomingMessage, res: http.ServerResponse, pathname: string): Promise<void> {
        let body = '';
        
        req.on('data', (chunk) => {
            body += chunk.toString();
        });

        req.on('aborted', () => {
            if (!res.writableEnded) {
                res.setHeader('Content-Type', 'application/json');
                res.writeHead(499);
                res.end(JSON.stringify({
                    error: 'Request aborted by client'
                }));
            }
        });
        
        req.on('end', async () => {
            try {
                // Extract tool name from path like /api/node/set_position
                const pathParts = pathname.split('/').filter(p => p);
                if (pathParts.length < 3) {
                    res.writeHead(400);
                    res.end(JSON.stringify({ error: 'Invalid API path. Use /api/{category}/{tool_name}' }));
                    return;
                }
                
                const category = pathParts[1];
                const toolName = pathParts[2];
                const fullToolName = `${category}_${toolName}`;
                
                // Parse parameters with enhanced error handling
                let params;
                try {
                    params = body ? JSON.parse(body) : {};
                } catch (parseError: any) {
                    // Try to fix JSON issues
                    const fixedBody = this.fixCommonJsonIssues(body);
                    try {
                        params = JSON.parse(fixedBody);
                        console.log('[MCPServer] Fixed API JSON parsing issue');
                    } catch (secondError: any) {
                        res.writeHead(400);
                        res.end(JSON.stringify({
                            error: 'Invalid JSON in request body',
                            details: parseError.message,
                            receivedBody: body.substring(0, 200)
                        }));
                        return;
                    }
                }
                
                // Execute tool
                const result = await this.executeToolCall(fullToolName, params);
                
                res.writeHead(200);
                res.end(JSON.stringify({
                    success: true,
                    tool: fullToolName,
                    result: result
                }));
                
            } catch (error: any) {
                console.error('Simple API error:', error);
                res.writeHead(500);
                res.end(JSON.stringify({
                    success: false,
                    error: error.message,
                    tool: pathname
                }));
            }
        });
    }

    private getSimplifiedToolsList(): any[] {
        return this.toolsList.map(tool => {
            const parts = tool.name.split('_');
            const category = parts[0];
            const toolName = parts.slice(1).join('_');
            
            return {
                name: tool.name,
                category: category,
                toolName: toolName,
                description: tool.description,
                apiPath: `/api/${category}/${toolName}`,
                curlExample: this.generateCurlExample(category, toolName, tool.inputSchema)
            };
        });
    }

    private generateCurlExample(category: string, toolName: string, schema: any): string {
        // Generate sample parameters based on schema
        const sampleParams = this.generateSampleParams(schema);
        const jsonString = JSON.stringify(sampleParams, null, 2);
        
        return `curl -X POST http://127.0.0.1:8585/api/${category}/${toolName} \\
  -H "Content-Type: application/json" \\
  -d '${jsonString}'`;
    }

    private generateSampleParams(schema: any): any {
        if (!schema || !schema.properties) return {};
        
        const sample: any = {};
        for (const [key, prop] of Object.entries(schema.properties as any)) {
            const propSchema = prop as any;
            switch (propSchema.type) {
                case 'string':
                    sample[key] = propSchema.default || 'example_string';
                    break;
                case 'number':
                    sample[key] = propSchema.default || 42;
                    break;
                case 'boolean':
                    sample[key] = propSchema.default || true;
                    break;
                case 'object':
                    sample[key] = propSchema.default || { x: 0, y: 0, z: 0 };
                    break;
                default:
                    sample[key] = 'example_value';
            }
        }
        return sample;
    }

    public updateSettings(settings: MCPServerSettings) {
        this.settings = settings;
        if (this.httpServer) {
            this.stop();
            this.start();
        }
    }
}

// HTTP transport doesn't need persistent connections
// MCP over HTTP uses request-response pattern
