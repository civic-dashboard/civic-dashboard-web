import { Check, ChevronsUpDown } from 'lucide-react';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { cn } from '@/components/ui/utils';
import {
  useCallback,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { Button } from '@/components/ui/button';

type Option<ID extends number | string> = {
  id: ID;
  label: string;
};

type Props<ID extends number | string> = {
  options: Option<ID>[];
  onSelect: NoInfer<(id: ID) => void>;
  multiple: boolean;
  value?: ID | ID[];
  placeholder?: string;
  noResults?: string;
  /** Hides search bar if false */
  searchable?: boolean;
  /** Keeps original order if false. Otherwise, reorders the items in the combo box based on selection */
  reorderSelected?: boolean;
  /** Scroll the dropdown list to the top when the search query changes - this is useful to keep the searched item in view */
  resetScrollOnSearch?: boolean;
  defaultValue?: ID | ID[];
};

// TODO: how to dynamically/responsively size this?
export const Combobox = <ID extends number | string>({
  options,
  onSelect,
  multiple,
  value,
  placeholder,
  noResults,
  searchable = true,
  reorderSelected = true,
  resetScrollOnSearch = false,
  defaultValue = undefined,
}: Props<ID>) => {
  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const commandListRef = useRef<HTMLDivElement>(null);

  const scrollListToTop = useCallback(() => {
    const list = commandListRef.current;
    if (list) list.scrollTop = 0;
  }, []);

  useLayoutEffect(() => {
    if (resetScrollOnSearch) scrollListToTop();
  }, [searchQuery, resetScrollOnSearch, scrollListToTop]);

  const onSearchValueChange = useCallback(
    (value: string) => {
      if (!resetScrollOnSearch) return;
      scrollListToTop();
      setSearchQuery(value);
    },
    [resetScrollOnSearch, scrollListToTop],
  );

  const handleOpenChange = useCallback(
    (isOpen: boolean) => {
      setOpen(isOpen);
      if (!isOpen) setSearchQuery('');
    },
    [setOpen, setSearchQuery],
  );

  if (multiple && !Array.isArray(value)) {
    throw new Error(
      'Must pass list of strings for value if using multiple option on combobox.',
    );
  } else if (!multiple && Array.isArray(value)) {
    throw new Error(
      'Must pass string or undefined for value if not using multiple option on combobox.',
    );
  }

  const optionMap = useMemo(
    () => Object.fromEntries(options.map((opt) => [opt.id, opt])),
    [options],
  );

  const isEmpty = useMemo(
    () => (Array.isArray(value) && value.length === 0) || value === undefined,
    [value],
  );

  const displayedValue = useMemo(() => {
    if (Array.isArray(value)) {
      if (value.length === 0) return placeholder;
      return value.map((id) => optionMap[id].label).join(', ');
    }
    if (value === undefined) {
      if (defaultValue !== undefined) {
        if (Array.isArray(defaultValue)) {
          return defaultValue
            .map((id) => optionMap[id]?.label ?? '')
            .join(', ');
        }
        return optionMap[defaultValue]?.label ?? placeholder;
      }
      return placeholder;
    }
    return optionMap[value].label;
  }, [defaultValue, optionMap, placeholder, value]);

  const isValueSelected = useCallback(
    (id: ID) => {
      if (Array.isArray(value)) return value.includes(id);
      return value === id;
    },
    [value],
  );

  const orderedOptions = useMemo(
    () =>
      reorderSelected
        ? [
            ...options.filter((opt) => isValueSelected(opt.id)),
            ...options.filter((opt) => !isValueSelected(opt.id)),
          ]
        : options,
    [options, isValueSelected, reorderSelected],
  );

  const listId = useId();

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-controls={open ? listId : undefined}
          aria-expanded={open}
          className={cn(
            'max-w-[300px] justify-between border-neutral-200 rounded-md',
            isEmpty && 'text-gray-500',
          )}
        >
          <span className="text-ellipsis overflow-hidden whitespace-nowrap">
            {displayedValue}
          </span>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="max-w-[500px] p-0">
        <div id={listId}>
          <Command>
            {searchable && (
              <CommandInput
                placeholder={placeholder}
                onValueChange={
                  resetScrollOnSearch ? onSearchValueChange : undefined
                }
              />
            )}
            <CommandList ref={commandListRef}>
              {noResults && <CommandEmpty>{noResults}</CommandEmpty>}
              <CommandGroup>
                {orderedOptions.map((option) => (
                  <CommandItem
                    key={option.id}
                    value={option.label}
                    onSelect={() => onSelect(option.id)}
                  >
                    {option.label}
                    <Check
                      className={cn(
                        'ml-auto',
                        isValueSelected(option.id)
                          ? 'opacity-100'
                          : 'opacity-0',
                      )}
                    />
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </div>
      </PopoverContent>
    </Popover>
  );
};
