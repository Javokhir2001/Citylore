import { ConnectionState } from '../../components/connection-state';

export const metadata = { title: 'Stories' };

export default function ChatPage() {
  return (
    <>
      <header className="mb-10 max-w-[800px] compact:mb-7">
        <p className="mb-[22px] text-[0.7rem] leading-[1.5] font-bold tracking-[0.18em]
          text-accent uppercase">
          Explore / Chat
        </p>
        <h1 className="font-display text-[clamp(2.4rem,4.6vw,4.5rem)] leading-[1.08]
          font-normal tracking-[-0.045em] text-balance">
          Every place has a story.
        </h1>
        <p className="mt-[22px] text-muted">
          Bring a question. Leave with a different perspective.
        </p>
      </header>
      <ConnectionState title="Storytelling is not connected">
        There is no active conversation or AI connection yet. Messages and photographs
        cannot be sent, and no credits are charged.
      </ConnectionState>
      <fieldset className="mt-6 min-w-0 max-w-[760px] rounded-sm border border-rule p-5" disabled>
        <legend className="sr-only">Story composer — unavailable until connected</legend>
        <label className="text-[0.8rem]" htmlFor="message">Your question</label>
        <textarea
          className="block w-full resize-y border-0 bg-transparent px-0 py-3 text-muted"
          id="message"
          placeholder="What caught your eye?"
          rows={2}
        />
        <div className="flex items-center justify-between gap-5 text-[0.8rem] text-muted
          compact:items-start">
          <span>Connect your account to begin.</span>
          <button
            className="min-h-11 rounded-sm border-0 bg-disabled px-6 py-[10px] text-disabled-text"
            type="button"
          >
            Send ↗
          </button>
        </div>
      </fieldset>
    </>
  );
}
