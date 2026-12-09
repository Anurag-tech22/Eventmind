import type { ReactElement } from 'react';
import { PlannerApp } from '@/components/PlannerApp';

/** Renders the primary EventMind planner page shell. */
export default function HomePage(): ReactElement {
  return (
    <>
      <header className="site">
        <h1>EventMind</h1>
        <p className="lede">
          Enter your event details. A Mastermind assigns the work, a Workhorse completes each step
          and a Devil’s Advocate sends back every mistake it finds.
        </p>
      </header>
      <main id="main" tabIndex={-1}>
        <PlannerApp />
      </main>
    </>
  );
}
