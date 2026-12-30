'use client';
import AgendaItemResults from '@/app/councillors/[contactSlug]/components/AgendaItemResults';
import { VoteTerm } from '@/logic/voteTerm';
//import { useState } from 'react';
//import { SearchInput } from '@/components/SearchInput';

export default function CouncillorVoteContent({
  contactSlug,
  currentPage,
  term,
  showTermSelector = true,
}: {
  contactSlug: string;
  currentPage: number;
  term: VoteTerm;
  showTermSelector?: boolean;
}) {
  //const [searchTerm, setSearchTerm] = useState(''); // frontend search removed with Issue #238

  return (
    <>
      {/* 
      <SearchInput
        onChange={setSearchTerm}
        aria-label="Search agenda items"
        placeholder="Search agenda items…"
        className="dark:bg-transparent"
      />
      */}
      <AgendaItemResults
        currentPage={currentPage}
        //searchTerm={searchTerm}
        contactSlug={contactSlug}
        term={term}
        showTermSelector={showTermSelector}
      />
    </>
  );
}
