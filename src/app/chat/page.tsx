import { ConnectionState } from '../../components/connection-state';
import { PageHeading } from '../../components/page-heading';

export const metadata = { title: 'Stories' };

export default function ChatPage() {
  return (
    <>
      <PageHeading
        eyebrow="Explore / Chat"
        title="Every place has a story."
        description="Bring a question. Leave with a different perspective."
      />
      <ConnectionState title="Storytelling is not connected">
        There is no active conversation or AI connection yet. Messages and photographs
        cannot be sent, and no credits are charged.
      </ConnectionState>
      <fieldset className="mt-6 min-w-0 max-w-[680px] rounded-sm border border-rule p-5" disabled>
        <legend className="sr-only">Story composer — unavailable until connected</legend>
        <label className="text-sm" htmlFor="message">Your question</label>
        <textarea
          className="block w-full resize-y border-0 bg-transparent px-0 py-3 text-muted"
          id="message"
          placeholder="What caught your eye?"
          rows={2}
        />
        <div className="flex flex-wrap items-center justify-between gap-4 text-xs text-muted">
          <span>Connect your account to begin.</span>
          <button
            className="min-h-11 min-w-[88px] rounded-sm border-0 bg-disabled px-6
              py-2.5 text-sm text-disabled-text disabled:cursor-not-allowed"
            type="button"
          >
            Send
          </button>
        </div>
      </fieldset>
    </>
  );
}
