import { useEditor } from '../stores/editorStore';
import { useEditorContext } from './editorContext';
import { applyDrawingLayout } from '../features/seedDesign';
import { backend } from '../services';
import { toast } from '../components/ui';

/** Bring the drawing's furniture layout into the open design (after saving the current one as a version). */
export function useDrawingLayout() {
  const { plan, index, project } = useEditorContext();
  const current = plan?.layout_version ?? 1;
  const used = useEditor((s) => s.design.layoutVersion ?? 1);

  const apply = async () => {
    if (!plan) return;
    try {
      await backend.createVersion(project.id, `Before drawing layout - ${new Date().toLocaleString()}`, useEditor.getState().design);
    } catch (e) {
      toast(`Nothing was changed: your current design could not be saved first (${(e as Error).message})`, 'error');
      return;
    }
    const ed = useEditor.getState();
    ed.select(null);
    ed.commit('Use the drawing layout', (d) => applyDrawingLayout(d, plan, index.fixtures));
    toast('Furniture now follows the drawing. Your earlier design is in the Versions tab.', 'success');
  };
  const keepMine = () => useEditor.getState().commit('Keep my furniture', (d) => ({ ...d, layoutVersion: current }));

  return { available: !!plan?.cad_furniture_layout?.length, updateAvailable: used < current, apply, keepMine };
}

