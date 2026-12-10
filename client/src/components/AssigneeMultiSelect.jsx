import React, { useEffect, useRef, useState } from 'react';
import { Check, User } from 'lucide-react';
import clsx from 'clsx';
import AvatarStack from './AvatarStack';
import UserAvatar from './UserAvatar';

export default function AssigneeMultiSelect({
  idPrefix,
  users = [],
  selectedIds,
  onChange,
  onOpen,
  triggerClassName,
  menuZIndex = 'z-50',
  showSingleUserName = false,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const containerRef = useRef(null);
  const triggerRef = useRef(null);
  const searchRef = useRef(null);

  const selectedUsers = selectedIds.map(id => (
    users.find(user => user._id === id) || { _id: id, name: 'Unknown user' }
  ));
  const filteredUsers = users.filter(user => (
    user.name?.toLowerCase().includes(search.trim().toLowerCase())
  ));
  const unassignedOptionId = `${idPrefix}-unassigned-option`;

  useEffect(() => {
    if (!isOpen) return undefined;

    const handleClickOutside = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) setIsOpen(false);
    };
    const handleEscape = (event) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) searchRef.current?.focus();
  }, [isOpen]);

  const closeDropdown = () => {
    setIsOpen(false);
    triggerRef.current?.focus();
  };

  const toggleUser = (userId) => {
    onChange(selectedIds.includes(userId)
      ? selectedIds.filter(id => id !== userId)
      : [...selectedIds, userId]);
  };

  const moveActiveOption = (index) => {
    const optionCount = filteredUsers.length + 1;
    const nextIndex = (index + optionCount) % optionCount;
    setActiveIndex(nextIndex);
    const optionId = nextIndex === 0
      ? unassignedOptionId
      : `${idPrefix}-user-option-${filteredUsers[nextIndex - 1]._id}`;
    requestAnimationFrame(() => {
      document.getElementById(optionId)?.scrollIntoView({ block: 'nearest' });
    });
  };

  const handleSearchKeyDown = (event) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      moveActiveOption(activeIndex + 1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      moveActiveOption(activeIndex - 1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (activeIndex === 0) {
        onChange([]);
        closeDropdown();
      } else {
        const activeUser = filteredUsers[activeIndex - 1];
        if (activeUser) toggleUser(activeUser._id);
      }
    }
  };

  return (
    <div className="relative min-w-0" ref={containerRef}>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => {
          const nextOpen = !isOpen;
          if (nextOpen) {
            setSearch('');
            setActiveIndex(0);
            onOpen?.();
          }
          setIsOpen(nextOpen);
        }}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={`${idPrefix}-dropdown`}
        className={triggerClassName}
      >
        <AvatarStack users={selectedUsers} showSingleUserName={showSingleUserName} />
        <User className={clsx("w-4 h-4 shrink-0 transition-transform", isOpen && "scale-110")} />
      </button>

      <div
        id={`${idPrefix}-dropdown`}
        aria-hidden={!isOpen}
        className={clsx(
          "absolute left-0 right-0 mt-1 flex max-h-80 origin-top flex-col overflow-hidden rounded-xl border border-slate-700 bg-slate-900 shadow-xl shadow-black/30 transition-[opacity,transform,visibility] duration-150 ease-out",
          menuZIndex,
          isOpen
            ? "visible scale-100 opacity-100"
            : "invisible pointer-events-none scale-95 opacity-0"
        )}
      >
        <div className="relative z-10 shrink-0 border-b border-slate-700/70 bg-slate-900 p-2">
          <input
            ref={searchRef}
            type="text"
            role="combobox"
            aria-label="Search members"
            aria-autocomplete="list"
            aria-expanded={isOpen}
            aria-controls={`${idPrefix}-options`}
            aria-activedescendant={activeIndex === 0
              ? unassignedOptionId
              : `${idPrefix}-user-option-${filteredUsers[activeIndex - 1]?._id}`}
            placeholder="Search members..."
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={handleSearchKeyDown}
            tabIndex={isOpen ? 0 : -1}
            className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-slate-200 placeholder:text-slate-500 outline-none transition focus:border-emerald-500/50 focus:ring-1 focus:ring-emerald-500/30"
          />
        </div>
        <div
          id={`${idPrefix}-options`}
          role="listbox"
          aria-label="Assign task to members"
          aria-multiselectable="true"
          className="min-h-0 max-h-64 flex-1 overflow-y-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden py-1"
        >
          <button
            id={unassignedOptionId}
            type="button"
            role="option"
            aria-selected={selectedIds.length === 0}
            onClick={() => {
              onChange([]);
              closeDropdown();
            }}
            className={clsx(
              "flex w-full items-center justify-between px-3.5 py-2.5 text-left text-sm font-medium text-slate-300",
              activeIndex === 0 && "ring-1 ring-inset ring-slate-600"
            )}
          >
            <span>Unassigned</span>
            <span
              className={clsx(
                "flex h-5 w-5 shrink-0 items-center justify-center rounded-full",
                selectedIds.length === 0
                  ? "bg-emerald-500 ring-4 ring-emerald-500/20"
                  : "border border-slate-600"
              )}
              aria-hidden="true"
            >
              <Check
                className={clsx(
                  "h-3 w-3 text-white transition-transform duration-150 motion-reduce:transition-none",
                  selectedIds.length === 0 ? "scale-100" : "scale-90 opacity-0"
                )}
                strokeWidth={3}
              />
            </span>
          </button>
          <div className="mx-3 my-1 border-t border-slate-700/70" role="separator" />
          {filteredUsers.length === 0 ? (
            <div className="px-4 py-3 text-center text-xs text-slate-400">
              {users.length === 0 ? 'No members available' : 'No members found'}
            </div>
          ) : (
            filteredUsers.map((user, index) => {
              const isSelected = selectedIds.includes(user._id);
              const optionIndex = index + 1;
              return (
                <button
                  key={user._id}
                  id={`${idPrefix}-user-option-${user._id}`}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => toggleUser(user._id)}
                  onKeyDown={(event) => {
                    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                      event.preventDefault();
                      searchRef.current?.focus();
                      moveActiveOption(optionIndex + (event.key === 'ArrowDown' ? 1 : -1));
                    }
                  }}
                  className={clsx(
                    "flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-sm font-medium text-slate-300",
                    isSelected && "bg-slate-800",
                    !isSelected && activeIndex === optionIndex && "ring-1 ring-inset ring-slate-600"
                  )}
                >
                  <UserAvatar
                    user={user}
                    size="sm"
                  />
                  <span className="min-w-0 flex-1 truncate">{user.name}</span>
                  {user.role?.toLowerCase() === 'admin' && (
                    <span className="shrink-0 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-300">Admin</span>
                  )}
                  <span
                    className={clsx(
                      "flex h-5 w-5 shrink-0 items-center justify-center rounded-full",
                      isSelected
                        ? "bg-emerald-500 ring-4 ring-emerald-500/20"
                        : "border border-slate-600"
                    )}
                    aria-hidden="true"
                  >
                    <Check
                      className={clsx(
                        "h-3 w-3 text-white transition-transform duration-150 motion-reduce:transition-none",
                        isSelected ? "scale-100" : "scale-90 opacity-0"
                      )}
                      strokeWidth={3}
                    />
                  </span>
                </button>
              );
            })
          )}
        </div>
        <button
          type="button"
          onClick={closeDropdown}
          tabIndex={isOpen ? 0 : -1}
          className="sticky bottom-0 w-full shrink-0 border-t border-slate-700 bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white-100 transition-colors hover:bg-slate-800 focus:outline-none"
        >
          Done
        </button>
      </div>
    </div>
  );
}
