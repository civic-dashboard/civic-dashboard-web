import React, { type JSX } from 'react';

type AnchorProps = JSX.IntrinsicElements['a'];
export type ExternalLinkProps = Omit<
  AnchorProps,
  'target' | 'rel' | 'children'
> & {
  children?: React.ReactNode;
};

export const ExternalLink: React.FC<ExternalLinkProps> = ({
  children,
  ...props
}) => (
  <a {...props} target="_blank" rel="noopener noreferrer">
    {children}
  </a>
);
