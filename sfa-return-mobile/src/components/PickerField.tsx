import React, { useMemo, useState } from 'react';
import { View, StyleSheet, TouchableOpacity } from 'react-native';
import { SearchableSelect, type SearchableOption } from './SearchableSelect';
import { LabelSm, BodySm } from './Typography';
import { ChevronDownIcon } from './Icons';

export interface PickerItem {
  id: number;
  label: string;
  sublabel?: string;
}

interface Props {
  label: string;
  value: number | null;
  items: PickerItem[];
  onSelect: (id: number | null) => void;
  placeholder?: string;
  /** Allow clearing an existing selection (single-select pickers). */
  clearable?: boolean;
}

/**
 * Single-select field that opens the shared searchable bottom sheet.
 * Replaces chip rows that used to mount every option at once (15k products
 * froze low-RAM devices); the sheet virtualizes its list.
 */
export function PickerField({
  label, value, items, onSelect, placeholder = 'Pilih...', clearable = true,
}: Props) {
  const [open, setOpen] = useState(false);
  const selected = useMemo(() => items.find((i) => i.id === value), [items, value]);

  const options: SearchableOption[] = useMemo(() => {
    const list: SearchableOption[] = items.map((i) => ({
      id: i.id,
      label: i.label,
      sublabel: i.sublabel,
      selected: i.id === value,
    }));
    if (clearable && value != null) {
      list.unshift({ id: -1, label: 'Hapus pilihan', selected: false });
    }
    return list;
  }, [items, value, clearable]);

  return (
    <View style={styles.group}>
      <LabelSm>{label}</LabelSm>
      <TouchableOpacity
        style={styles.trigger}
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`${label}, pilih`}
        activeOpacity={0.85}
      >
        <BodySm numberOfLines={1} style={selected ? styles.value : styles.placeholder}>
          {selected?.label ?? placeholder}
        </BodySm>
        <ChevronDownIcon size={16} color="#475569" />
      </TouchableOpacity>

      <SearchableSelect
        visible={open}
        title={label}
        options={options}
        onSelect={(id) => {
          setOpen(false);
          onSelect(id === -1 ? null : Number(id));
        }}
        onClose={() => setOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: 6 },
  trigger: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8,
    minHeight: 44, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0',
    borderRadius: 8, paddingHorizontal: 12,
  },
  value: { flex: 1, color: '#111827' },
  placeholder: { flex: 1, color: '#94A3B8' },
});

export default PickerField;
