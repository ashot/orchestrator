import { App } from '@slack/bolt';
import { WebClient } from '@slack/web-api';
import { Database } from '../shared/database';
import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

export class SlackBot {
  private app: App;
  private db: Database;
  private web: WebClient;
  private userSessions: Map<string, string> = new Map(); // userId -> sessionId

  constructor(token: string, signingSecret: string, appToken: string) {
    this.app = new App({
      token,
      signingSecret,
      appToken,
      socketMode: true
    });

    this.web = new WebClient(token);
    this.db = new Database('slack-bot');
    this.setupEventHandlers();
  }

  async start() {
    await this.app.start();
    console.log('⚡️ Slack bot is running!');
  }

  private setupEventHandlers() {
    // Handle /sessions command
    this.app.command('/sessions', async ({ command, ack, respond }) => {
      await ack();
      
      const sessions = await this.db.getAllSessions();
      const blocks = this.formatSessionsList(sessions);
      
      await respond({
        blocks,
        text: 'Your Claude Code sessions'
      });
    });

    // Handle /select command
    this.app.command('/select', async ({ command, ack, respond }) => {
      await ack();
      
      const sessionId = command.text.trim();
      if (!sessionId) {
        await respond('Please provide a session ID: `/select <session-id>`');
        return;
      }

      this.userSessions.set(command.user_id, sessionId);
      
      const session = await this.db.getSession(sessionId);
      const events = await this.db.getSessionEvents(sessionId);
      const recentEvents = events.slice(-5); // Last 5 events
      
      await respond({
        blocks: this.formatSessionDetails(session, recentEvents),
        text: `Selected session: ${session.projectName}`
      });
    });

    // Handle /prompt command
    this.app.command('/prompt', async ({ command, ack, respond }) => {
      await ack();
      
      const sessionId = this.userSessions.get(command.user_id);
      if (!sessionId) {
        await respond('Please select a session first with `/select <session-id>`');
        return;
      }

      const prompt = command.text.trim();
      if (!prompt) {
        await respond('Please provide a prompt: `/prompt <your message>`');
        return;
      }

      await respond('Sending prompt to Claude...');
      
      try {
        const result = await this.sendPromptToClaude(sessionId, prompt);
        await this.postToChannel(command.channel_id, {
          text: 'Claude response',
          blocks: [{
            type: 'section',
            text: {
              type: 'mrkdwn',
              text: `*You:* ${prompt}\n\n*Claude:* ${result.output}`
            }
          }]
        });
      } catch (error) {
        await respond(`Error: ${error.message}`);
      }
    });

    // Handle /undo command
    this.app.command('/undo', async ({ command, ack, respond }) => {
      await ack();
      
      const operationId = command.text.trim();
      if (!operationId) {
        await respond('Please provide an operation ID: `/undo <operation-id>`');
        return;
      }

      try {
        const result = await this.undoOperation(operationId);
        await respond(`✅ Operation undone: ${result.output}`);
      } catch (error) {
        await respond(`❌ Failed to undo: ${error.message}`);
      }
    });

    // Handle app mentions
    this.app.event('app_mention', async ({ event, say }) => {
      const sessionId = this.userSessions.get(event.user);
      
      if (!sessionId) {
        await say('Please select a session first with `/select <session-id>`');
        return;
      }

      // Extract the message after the mention
      const text = event.text.replace(/<@[A-Z0-9]+>/g, '').trim();
      
      if (text) {
        await say('Processing your request...');
        
        try {
          const result = await this.sendPromptToClaude(sessionId, text);
          await say({
            text: 'Claude response',
            blocks: [{
              type: 'section',
              text: {
                type: 'mrkdwn',
                text: `*Claude:* ${result.output}`
              }
            }]
          });
        } catch (error) {
          await say(`Error: ${error.message}`);
        }
      }
    });

    // Handle interactive button clicks
    this.app.action('approve_operation', async ({ body, ack, respond }) => {
      await ack();
      
      const operationId = body.actions[0].value;
      // Send approval to Claude
      await respond('✅ Operation approved');
    });

    this.app.action('deny_operation', async ({ body, ack, respond }) => {
      await ack();
      
      const operationId = body.actions[0].value;
      // Send denial to Claude
      await respond('❌ Operation denied');
    });
  }

  private formatSessionsList(sessions: any[]): any[] {
    const blocks: any[] = [
      {
        type: 'header',
        text: {
          type: 'plain_text',
          text: '📋 Your Claude Code Sessions'
        }
      }
    ];

    sessions.forEach((session, index) => {
      blocks.push({
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: `*${index + 1}. ${session.projectName}*\n` +
                `ID: \`${session.sessionId}\`\n` +
                `Path: ${session.projectPath}\n` +
                `Last activity: <!date^${Math.floor(session.lastActivity / 1000)}^{date_short} {time}|${new Date(session.lastActivity).toISOString()}>`
        },
        accessory: {
          type: 'button',
          text: {
            type: 'plain_text',
            text: 'Select'
          },
          value: session.sessionId,
          action_id: `select_session_${session.sessionId}`
        }
      });
    });

    return blocks;
  }

  private formatSessionDetails(session: any, recentEvents: any[]): any[] {
    const blocks: any[] = [
      {
        type: 'header',
        text: {
          type: 'plain_text',
          text: `💻 ${session.projectName}`
        }
      },
      {
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: `*Session ID:* \`${session.sessionId}\`\n` +
                `*Project:* ${session.projectPath}\n` +
                `*Status:* ${session.isActive ? '🟢 Active' : '⚫ Inactive'}`
        }
      },
      {
        type: 'divider'
      },
      {
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: '*Recent conversation:*'
        }
      }
    ];

    recentEvents.forEach(event => {
      if (event.type === 'user' || event.type === 'assistant') {
        const speaker = event.type === 'user' ? '👤 You' : '🤖 Claude';
        const content = typeof event.content === 'string' 
          ? event.content 
          : JSON.stringify(event.content);
        
        blocks.push({
          type: 'section',
          text: {
            type: 'mrkdwn',
            text: `*${speaker}:* ${content.substring(0, 200)}${content.length > 200 ? '...' : ''}`
          }
        });
      }
    });

    return blocks;
  }

  private async sendPromptToClaude(sessionId: string, prompt: string): Promise<any> {
    const session = await this.db.getSession(sessionId);
    
    const { stdout, stderr } = await execAsync(
      `claude --resume "${sessionId}" "${prompt}"`,
      { cwd: session.projectPath }
    );
    
    return { success: true, output: stdout };
  }

  private async undoOperation(operationId: string): Promise<any> {
    const { stdout, stderr } = await execAsync(
      `npx ccundo undo ${operationId} --yes`
    );
    
    return { success: true, output: stdout };
  }

  private async postToChannel(channelId: string, message: any) {
    await this.web.chat.postMessage({
      channel: channelId,
      ...message
    });
  }

  // Method to handle notifications from Claude
  async notifySession(sessionId: string, message: string) {
    // Find users tracking this session
    for (const [userId, userSessionId] of this.userSessions.entries()) {
      if (userSessionId === sessionId) {
        try {
          await this.web.chat.postMessage({
            channel: userId, // DM the user
            text: `🔔 Update from Claude (${sessionId}): ${message}`
          });
        } catch (error) {
          console.error('Failed to send notification:', error);
        }
      }
    }
  }
}