import { PageLayout } from '@daisforge/ui';
import type { ReactNode } from 'react';
import { PlatformHeader } from './PlatformHeader';
import { PreviewBoundary } from './PreviewBoundary';

export function PrototypeShell({ children, slug, tools }: { children: ReactNode; slug?: string; tools?: ReactNode }) {
  return <div className="prototype-shell">
    <PlatformHeader />
    {tools}
    <PageLayout className="prototype-viewport">
      <div className="prototype-content" data-prototype={slug}>
        <PreviewBoundary key={slug}>{children}</PreviewBoundary>
      </div>
    </PageLayout>
  </div>;
}
