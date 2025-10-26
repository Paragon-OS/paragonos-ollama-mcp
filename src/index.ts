// src/index.ts
/**
 * @license
 * Copyright (c) [Your Name or Organisation] [Year]
 *
 * This file is part of [Project Name].
 *
 * [Project Name] is licensed under the GNU Affero General Public License v3.0.
 * You may obtain a copy of the license at https://www.gnu.org/licenses/agpl-3.0.html
 *
 * Unless required by applicable law or agreed to in writing, software distributed
 * under the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR
 * CONDITIONS OF ANY KIND, either express or implied.
 *
 * See the License for the specific language governing permissions and limitations.
 */
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import type { CallToolRequest } from '@modelcontextprotocol/sdk/types.js';
import fetch from 'node-fetch';
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

export class OllamaMCPServer {
  private server: Server;
  private ollamaApi: string;
  private defaultModel: string;

  constructor(ollamaApi: string = 'http://localhost:11434') {
    this.ollamaApi = ollamaApi;
    
    // Read default model from mcp.json
    try {
      const mcpConfigPath = join(__dirname, '..', 'mcp.json');
      const mcpConfigContent = readFileSync(mcpConfigPath, 'utf-8');
      const mcpConfig = JSON.parse(mcpConfigContent);
      this.defaultModel = mcpConfig.config?.defaultModel?.default || 'llama2';
    } catch {
      this.defaultModel = 'llama2';
    }
    this.server = new Server(
      {
        name: 'ollama-mcp',
        version: '1.0.9',
      },
      {
        capabilities: {
          tools: {},
        },
      }
    );

    this.setupTools();
  }

  private setDefaultModel(model: string): void {
    this.defaultModel = model;
  }

  private getDefaultModel(): string {
    return this.defaultModel;
  }

  private setupTools() {
    this.server.setRequestHandler(ListToolsRequestSchema, async () => {
      return {
        tools: [
          {
            name: 'ollama-llm-list-models',
            description: 'List all available Ollama models',
            inputSchema: {
              type: 'object',
              properties: {},
            },
          },
          {
            name: 'ollama-llm-pull-model',
            description: 'Pull a new Ollama model',
            inputSchema: {
              type: 'object',
              required: ['name'],
              properties: {
                name: {
                  type: 'string',
                  description: 'Name of the model to pull',
                },
              },
            },
          },
          {
            name: 'ollama-llm-chat',
            description: 'Chat with an Ollama model (uses default model if model not specified)',
            inputSchema: {
              type: 'object',
              required: ['messages'],
              properties: {
                model: {
                  type: 'string',
                  description: 'Name of the model to chat with (optional, uses default if not specified)',
                },
                messages: {
                  type: 'array',
                  description: 'Array of chat messages',
                  items: {
                    type: 'object',
                    required: ['role', 'content'],
                    properties: {
                      role: {
                        type: 'string',
                        enum: ['system', 'user', 'assistant'],
                        description: 'Role of the message sender',
                      },
                      content: {
                        type: 'string',
                        description: 'Content of the message',
                      },
                    },
                  },
                },
              },
            },
          },
          {
            name: 'ollama-llm-model-info',
            description: 'Get information about a specific Ollama model',
            inputSchema: {
              type: 'object',
              required: ['name'],
              properties: {
                name: {
                  type: 'string',
                  description: 'Name of the model to get information about',
                },
              },
            },
          },
          {
            name: 'ollama-llm-set-default-model',
            description: 'Set the default Ollama model for chat operations',
            inputSchema: {
              type: 'object',
              required: ['model'],
              properties: {
                model: {
                  type: 'string',
                  description: 'Name of the model to set as default',
                },
              },
            },
          },
        ],
      };
    });

    this.server.setRequestHandler(CallToolRequestSchema, async (request: CallToolRequest) => {
      const { name, arguments: args } = request.params;

      try {
        switch (name) {
          case 'ollama-llm-list-models': {
            const response = await fetch(`${this.ollamaApi}/api/tags`);
            const data = await response.json();
            return {
              content: [
                {
                  type: 'text',
                  text: JSON.stringify(data, null, 2),
                },
              ],
            };
          }

          case 'ollama-llm-pull-model': {
            if (!args?.name) {
              throw new Error('Model name is required');
            }
            const response = await fetch(`${this.ollamaApi}/api/pull`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ name: args.name }),
            });
            const data = await response.json();
            return {
              content: [
                {
                  type: 'text',
                  text: JSON.stringify(data, null, 2),
                },
              ],
            };
          }

          case 'ollama-llm-chat': {
            if (!args?.messages) {
              throw new Error('Messages are required');
            }
            const model = args.model || this.defaultModel;
            const response = await fetch(`${this.ollamaApi}/api/chat`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                model: model,
                messages: args.messages,
                stream: false,
              }),
            });
            const data = await response.json();
            return {
              content: [
                {
                  type: 'text',
                  text: JSON.stringify(data, null, 2),
                },
              ],
            };
          }

          case 'ollama-llm-model-info': {
            if (!args?.name) {
              throw new Error('Model name is required');
            }
            const response = await fetch(`${this.ollamaApi}/api/show`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ name: args.name }),
            });
            const data = await response.json();
            return {
              content: [
                {
                  type: 'text',
                  text: JSON.stringify(data, null, 2),
                },
              ],
            };
          }

          case 'ollama-llm-set-default-model': {
            if (!args?.model || typeof args.model !== 'string') {
              throw new Error('Model name is required');
            }
            const modelName = args.model as string;
            this.setDefaultModel(modelName);
            return {
              content: [
                {
                  type: 'text',
                  text: JSON.stringify({ defaultModel: this.getDefaultModel() }, null, 2),
                },
              ],
            };
          }

          default:
            throw new Error(`Unknown tool: ${name}`);
        }
      } catch (error) {
        return {
          content: [
            {
              type: 'text',
              text: `Error: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    });
  }

  async connect() {
    const transport = new StdioServerTransport();
    await this.server.connect(transport);
    console.error('[ollama-mcp] Server started and connected successfully');
  }
}

export default OllamaMCPServer;
