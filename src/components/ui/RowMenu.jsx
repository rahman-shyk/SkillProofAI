import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MoreHorizontal } from "lucide-react";

export default function RowMenu({ items, label = "Open actions" }) {
  const buttonRef = useRef(null);
  const menuRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ top: 0, left: 0 });

  useLayoutEffect(() => {
    if (!open || !buttonRef.current || !menuRef.current) return;
    const buttonRect = buttonRef.current.getBoundingClientRect();
    const menuRect = menuRef.current.getBoundingClientRect();
    const gap = 6;
    const padding = 8;
    const roomBelow = window.innerHeight - buttonRect.bottom;
    const placeAbove = roomBelow < menuRect.height + gap && buttonRect.top > menuRect.height + gap;
    const top = placeAbove
      ? buttonRect.top - menuRect.height - gap
      : Math.min(buttonRect.bottom + gap, window.innerHeight - menuRect.height - padding);
    const left = Math.max(padding, Math.min(
      buttonRect.right - menuRect.width,
      window.innerWidth - menuRect.width - padding,
    ));
    setPosition({ top, left });
  }, [open, items.length]);

  useEffect(() => {
    if (!open) return undefined;
    const close = () => setOpen(false);
    const handleKeyDown = event => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setOpen(false);
      buttonRef.current?.focus();
    };
    const handlePointerDown = event => {
      if (!buttonRef.current?.contains(event.target) && !menuRef.current?.contains(event.target)) close();
    };
    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const firstItem = menuRef.current?.querySelector("button:not(:disabled)");
    if (firstItem) firstItem.focus();
    else menuRef.current?.focus();
  }, [open]);

  function moveFocus(direction) {
    const buttons = [...menuRef.current.querySelectorAll("button:not(:disabled)")];
    if (!buttons.length) return;
    const index = buttons.indexOf(document.activeElement);
    buttons[(index + direction + buttons.length) % buttons.length].focus();
  }

  function handleMenuKeyDown(event) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      moveFocus(1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      moveFocus(-1);
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      const buttons = menuRef.current.querySelectorAll("button:not(:disabled)");
      buttons[event.key === "Home" ? 0 : buttons.length - 1]?.focus();
    }
  }

  return <>
    <button
      ref={buttonRef}
      type="button"
      className="ui-menu-btn"
      aria-label={label}
      aria-haspopup="menu"
      aria-expanded={open}
      onClick={() => setOpen(value => !value)}
    >
      <MoreHorizontal size={19} aria-hidden="true"/>
    </button>
    {open && createPortal(
      <div
        ref={menuRef}
        className="ui-menu-list"
        role="menu"
        tabIndex={-1}
        style={position}
        onKeyDown={handleMenuKeyDown}
      >
        {items.map((item, index) => {
          const Icon = item.icon;
          return <button
            key={`${item.label}-${index}`}
            type="button"
            role="menuitem"
            className={item.danger ? "danger" : ""}
            disabled={item.disabled}
            onClick={() => {
              setOpen(false);
              item.onClick?.();
            }}
          >
            {Icon && <Icon size={15} aria-hidden="true"/>}
            {item.label}
          </button>;
        })}
      </div>,
      document.body,
    )}
  </>;
}
