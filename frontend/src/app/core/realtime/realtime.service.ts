import { Injectable, inject, signal } from '@angular/core';
import { HubConnection, HubConnectionBuilder, HubConnectionState, LogLevel } from '@microsoft/signalr';
import { Subject } from 'rxjs';
import { ChatMessage } from '../models';
import { AuthService } from '../auth/auth.service';

export interface LiveNotification { title: string; message: string; link?: string; type: string; }

/** Live events from the API (SignalR). The auth cookie is sent automatically. */
@Injectable({ providedIn: 'root' })
export class RealtimeService {
  private auth = inject(AuthService);
  private hub: HubConnection | null = null;

  readonly connected = signal(false);
  readonly message$ = new Subject<ChatMessage>();
  readonly messageDeleted$ = new Subject<{ id: string; conversationId: string }>();
  readonly conversationsChanged$ = new Subject<void>();
  readonly typing$ = new Subject<{ conversationId: string; userId: string; name: string }>();
  readonly notification$ = new Subject<LiveNotification>();
  readonly boardChanged$ = new Subject<{ taskId: string }>();
  readonly taskCommented$ = new Subject<{ taskId: string }>();

  async start() {
    if (this.hub) return;
    this.hub = new HubConnectionBuilder()
      .withUrl('/hubs/app', { withCredentials: true })
      .withAutomaticReconnect()
      .configureLogging(LogLevel.Warning)
      .build();

    this.hub.on('message', m => this.message$.next(m));
    this.hub.on('messageDeleted', m => this.messageDeleted$.next(m));
    this.hub.on('conversationsChanged', () => this.conversationsChanged$.next());
    this.hub.on('typing', t => this.typing$.next(t));
    this.hub.on('notification', n => this.notification$.next(n));
    this.hub.on('boardChanged', e => this.boardChanged$.next(e));
    this.hub.on('taskCommented', e => this.taskCommented$.next(e));
    this.hub.onreconnected(() => this.connected.set(true));
    this.hub.onreconnecting(() => this.connected.set(false));
    this.hub.onclose(() => this.connected.set(false));

    try {
      await this.hub.start();
      this.connected.set(true);
    } catch {
      // Most likely the access token expired: refresh once and retry.
      try {
        await new Promise((res, rej) => this.auth.refresh().subscribe({ next: res, error: rej }));
        await this.hub.start();
        this.connected.set(true);
      } catch { this.connected.set(false); }
    }
  }

  async stop() {
    await this.hub?.stop();
    this.hub = null;
    this.connected.set(false);
  }

  joinProject(projectId: string) { this.invoke('JoinProject', projectId); }
  typing(conversationId: string) { this.invoke('Typing', conversationId); }

  private invoke(method: string, ...args: unknown[]) {
    if (this.hub?.state === HubConnectionState.Connected) this.hub.invoke(method, ...args).catch(() => {});
  }
}
