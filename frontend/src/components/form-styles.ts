import { cn } from '../lib/utils';
import { fieldClasses } from './ui/input-styles';

// Shared looks for the forms moved off style.css in #103 (goal, machine, body record, InBody
// import, backup). Kept as class strings so each form still renders its own elements.

// A field label stacked over its control. `.legacy .modal label` still sets the margin and
// column direction for the other modals; here the utilities name them.
export const fieldLabel =
  'mb-4 flex-col items-stretch gap-2 text-meta font-normal text-muted-foreground';

// A tighter label (the routine builder): the control sits 6px under the text and the form
// spaces its fields itself.
export const stackedFieldLabel =
  'flex-col items-stretch gap-2 text-meta font-normal text-muted-foreground';

// The common Input drops to 14px from 768px; touch screens keep 16px so iOS does not zoom (#104).
export const touchText = 'md:pointer-coarse:text-body';

// The browser's own select and textarea dressed like the common Input: the shared field look (ui/input-styles) plus the
// control heights of the UI spec (40px on a pointer screen, 48px on touch). The common Select (Radix)
// picks values differently, so every test that chooses an option would change (#101).
const fieldBox = cn(fieldClasses, 'text-foreground');
export const selectField = cn(fieldBox, 'h-10 cursor-pointer py-1 pointer-coarse:min-h-12');
export const textareaField = cn(fieldBox, 'min-h-20 resize-y py-2 pointer-coarse:min-h-24');

// A short explanation in a grey box under or above a field.
export const formHint = 'rounded-md bg-muted p-3 text-meta text-muted-foreground';
