import { useMemo, useState } from 'react';

import { HostCard } from '../components/hosts/host-card.js';
import { hostState } from '../components/hosts/host-state.js';
import { type InboxItem, NeedsYouInbox } from '../components/hosts/needs-you-inbox.js';
import { type CreateHostConnection, createHostConnection, useHostConnections } from '../components/hosts/use-host-connections.js';
import { ThemeToggle } from '../components/theme-toggle.js';
import { KnownHostStore } from '../connection/known-hosts.js';


/**
 * The home of the hosted web app: the computers this browser opened before, each with its state, and one inbox of
 * the questions their agents wait on the user for. A connection per computer stays open while the screen does;
 * opening a computer loads its own app under `/i/<instance id>`.
 */
export function HostsHomePage({ store = new KnownHostStore(), create = createHostConnection }: {
  readonly store?: KnownHostStore;
  readonly create?: CreateHostConnection;
}) {
  const [hosts, setHosts] = useState(() => store.list());
  const live = useHostConnections(hosts, create);
  const inbox = useMemo<InboxItem[]>(
    () => hosts
      .flatMap(host => (live.get(host.instanceId)?.questions ?? []).map(question => ({ host, question })))
      .toSorted((first, second) => first.question.askedAt.localeCompare(second.question.askedAt)),
    [hosts, live],
  );

  return (
    <div className="flex h-dvh flex-col">
      <header className="flex items-center justify-between gap-2 border-b px-4 py-2">
        <h1 className="text-sm font-semibold">Agent Remote Control</h1>
        <ThemeToggle />
      </header>
      <main className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-5 sm:px-6">
          <NeedsYouInbox items={inbox} />
          <section aria-labelledby="computers-title" className="flex flex-col gap-2">
            <h2 id="computers-title" className="px-1 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
              Your computers
            </h2>
            {hosts.length === 0
              ? (
                <p className="rounded-xl bg-card px-4 py-4 text-sm text-muted-foreground ring-1 ring-foreground/10">
                  This browser has not opened a computer yet. Open the link your server prints at startup, or scan its QR code
                  from Settings, Advanced, Remote access, and it appears here.
                </p>
              )
              : (
                <ul className="flex flex-col gap-3">
                  {hosts.map(host => (
                    <HostCard
                      key={host.instanceId}
                      host={host}
                      state={hostState(host, live.get(host.instanceId))}
                      onRename={(name) => {
                        store.rename(host.instanceId, name);
                        setHosts(store.list());
                      }}
                      onRemove={() => {
                        store.remove(host.instanceId);
                        setHosts(store.list());
                      }}
                    />
                  ))}
                </ul>
              )}
          </section>
        </div>
      </main>
    </div>
  );
}
