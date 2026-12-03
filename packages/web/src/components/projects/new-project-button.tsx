import { FolderPlus } from 'lucide-react';
import { useState } from 'react';

import { Button } from '../ui/button.js';

import { NewProjectDialog } from './new-project-dialog.js';


/** Opens the dialog that creates a project from a template. */
export function NewProjectButton() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button type="button" variant="ghost" size="sm" className="text-muted-foreground hover:text-foreground" onClick={() => setOpen(true)}>
        <FolderPlus aria-hidden />
        New project
      </Button>
      <NewProjectDialog open={open} onOpenChange={setOpen} />
    </>
  );
}
