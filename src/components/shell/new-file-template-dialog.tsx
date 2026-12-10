"use client";

import { useState } from "react";
import { CalendarDays, CheckSquare, FileText, Image as ImageIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { NOTE_TEMPLATES, type NoteTemplateId, useEditorStore } from "@/lib/store";

const TEMPLATE_ICONS: Record<NoteTemplateId, typeof FileText> = {
  blank: FileText,
  todo: CheckSquare,
  calendar: CalendarDays,
  moodboard: ImageIcon,
};

export function NewFileTemplateDialog() {
  const open = useEditorStore((s) => s.newTabTemplateDialogOpen);
  const closeTemplateDialog = useEditorStore((s) => s.closeTemplateDialog);
  const createTabFromTemplate = useEditorStore((s) => s.createTabFromTemplate);
  const promptForTemplateOnNewFile = useEditorStore((s) => s.settings.promptForTemplateOnNewFile);
  const updateSettings = useEditorStore((s) => s.updateSettings);

  const [selectedTemplate, setSelectedTemplate] = useState<NoteTemplateId>("blank");
  const cancel = () => {
    setSelectedTemplate("blank");
    closeTemplateDialog();
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) cancel();
      }}
    >
      <DialogContent className="workflow-dialog">
        <DialogHeader>
          <DialogTitle>New note</DialogTitle>
          <DialogDescription className="sr-only">
            Choose a template, then create your note.
          </DialogDescription>
        </DialogHeader>

        <div className="workflow-dialog-body popup-form">
          <div className="popup-preset-list" role="group" aria-label="Note templates">
            {NOTE_TEMPLATES.map((template) => {
              const Icon = TEMPLATE_ICONS[template.id];
              const active = selectedTemplate === template.id;
              return (
                <button
                  key={template.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedTemplate(template.id)}
                  className="popup-preset-row"
                >
                  <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", active ? "text-primary" : "text-muted-foreground")} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-foreground">{template.label}</p>
                    <p className="text-xs text-muted-foreground">{template.description}</p>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between border-t border-border pt-3 gap-3">
            <div>
              <p className="text-xs font-medium text-foreground">Show template picker for new notes</p>
            </div>
            <Switch
              aria-label="Show template picker when creating a note"
              checked={promptForTemplateOnNewFile}
              onCheckedChange={(checked) => updateSettings({ promptForTemplateOnNewFile: !!checked })}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={cancel}>Cancel</Button>
          <Button onClick={() => {
            createTabFromTemplate(selectedTemplate);
            setSelectedTemplate("blank");
          }}>
            {selectedTemplate === "blank" ? "Create blank note" : "Create note"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
