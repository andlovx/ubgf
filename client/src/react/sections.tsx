import { createContext, useContext, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';

/** The sections of the page shown (NewsSections), which the header lists under the main menu. */
const SectionsContext = createContext<{
  sections: string[];
  setSections: (sections: string[]) => void;
}>({ sections: [], setSections: () => {} });

export function SectionsProvider({ children }: { children: ReactNode }) {
  const [sections, setSections] = useState<string[]>([]);
  return (
    <SectionsContext.Provider value={{ sections, setSections }}>
      {children}
    </SectionsContext.Provider>
  );
}

/** The search parameter that names the section shown, such as `?ar=2024`. */
export const SECTION_PARAM = 'ar';

/** The page's sections, and the one shown: the one the address names, or else the first. */
export function useSections() {
  const { sections, setSections } = useContext(SectionsContext);
  const [params] = useSearchParams();
  const named = params.get(SECTION_PARAM);
  const selected = named !== null && sections.includes(named) ? named : sections[0];
  return { sections, setSections, selected };
}
