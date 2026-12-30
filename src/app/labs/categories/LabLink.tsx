import Link from 'next/link';
import type { ComponentProps } from 'react';

/**
 * A page can hold hundreds of these links and each target runs database
 * queries, so they are never prefetched.
 */
export const LabLink = ({
  className = 'classic-link',
  ...props
}: ComponentProps<typeof Link>) => (
  <Link {...props} className={className} prefetch={false} />
);
