import { HttpClient } from '@angular/common/http';
import { Injectable, ResourceRef, Signal, computed, effect, inject, signal } from '@angular/core';
import { catchError, exhaustMap, of, timer } from 'rxjs';
import { claimsApi } from './claims';
import { Session } from './session';

interface Revisions {
  claims: number;
  notifications: number;
}

@Injectable({ providedIn: 'root' })
export class LiveUpdates {
  private readonly session = inject(Session);
  private readonly http = inject(HttpClient);
  private readonly connected = signal(false);
  private readonly claimsRevision = signal(0);
  private readonly notificationsRevision = signal(0);
  readonly claimsConnected = this.connected.asReadonly();
  readonly notificationsConnected = computed(() => this.connected() && !this.session.isStaff());
  readonly claimsVersion = this.claimsRevision.asReadonly();
  readonly notificationsVersion = this.notificationsRevision.asReadonly();

  constructor() {
    effect(onCleanup => {
      const account = this.session.current();
      this.connected.set(false);
      if (!account) return;

      let previous: Revisions | null = null;
      const polling = timer(0, 1800).pipe(
        exhaustMap(() => this.http.get<Revisions>(claimsApi + '/updates', { timeout: 4000 }).pipe(
          catchError(() => of(null)),
        )),
      ).subscribe(current => {
        this.connected.set(current !== null);
        if (!current) {
          previous = null;
          return;
        }
        if (current.claims !== previous?.claims) this.claimsRevision.update(value => value + 1);
        if (current.notifications !== previous?.notifications) this.notificationsRevision.update(value => value + 1);
        previous = current;
      });

      onCleanup(() => polling.unsubscribe());
    });
  }
}

export function reloadOnLiveUpdate<T>(resource: ResourceRef<T>, changes: Signal<number>): void {
  let applied = changes();
  effect(() => {
    const revision = changes();
    if (revision === applied || resource.isLoading()) return;

    applied = revision;
    resource.reload();
  });
}
