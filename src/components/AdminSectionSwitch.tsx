import styles from "./AdminSectionSwitch.module.css";

export function AdminSectionSwitch<Section extends string>({
  label, sections, selected, onSelect,
}: {
  label: string;
  sections: ReadonlyArray<{ id: Section; label: string }>;
  selected: Section;
  onSelect: (section: Section) => void;
}) {
  return (
    <div className={styles.switcher} role="group" aria-label={label}>
      {sections.map((section) => (
        <button key={section.id} type="button" aria-pressed={selected === section.id} onClick={() => onSelect(section.id)}>
          {section.label}
        </button>
      ))}
    </div>
  );
}
