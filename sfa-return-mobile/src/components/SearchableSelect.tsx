import React, { useEffect, useState } from 'react';
import { View, TextInput, StyleSheet, TouchableOpacity, Modal, FlatList } from 'react-native';
import { Title, BodySm, LabelSm, Mono, FONT } from './Typography';
import { SearchIcon, CheckIcon } from './Icons';

export interface SearchableOption {
  id: string | number;
  label: string;
  sublabel?: string;
  selected?: boolean;
}

interface Props {
  visible: boolean;
  title: string;
  placeholder?: string;
  options: SearchableOption[];
  /** Multi-select keeps the sheet open and toggles options (e.g. products). */
  multi?: boolean;
  /** Hide the search box (short fixed lists like reasons). */
  searchable?: boolean;
  emptyText?: string;
  onSelect: (id: string | number) => void;
  onClose: () => void;
}

/** Bottom-sheet picker with search, same visual language as the rest of the app. */
export function SearchableSelect({
  visible, title, placeholder = 'Cari…', options, multi = false, searchable = true,
  emptyText = 'Tidak ada hasil.', onSelect, onClose,
}: Props) {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (visible) setQuery('');
  }, [visible]);

  const q = query.trim().toLowerCase();
  const filtered = q
    ? options.filter((o) => `${o.label} ${o.sublabel ?? ''}`.toLowerCase().includes(q))
    : options;

  const pick = (id: string | number) => {
    onSelect(id);
    if (!multi) onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <TouchableOpacity style={styles.overlay} activeOpacity={1} onPress={onClose} accessibilityLabel="Tutup pilihan">
        <TouchableOpacity style={styles.sheet} activeOpacity={1} onPress={() => {}} accessibilityViewIsModal>
          <View style={styles.header}>
            <Title>{title}</Title>
            <TouchableOpacity onPress={onClose} accessibilityRole="button" accessibilityLabel="Tutup">
              <LabelSm style={{ color: '#1E40AF' }}>Tutup</LabelSm>
            </TouchableOpacity>
          </View>

          {searchable && (
            <View style={styles.searchBox}>
              <SearchIcon size={16} color="#94A3B8" />
              <TextInput
                style={styles.searchInput}
                value={query}
                onChangeText={setQuery}
                placeholder={placeholder}
                placeholderTextColor="#94A3B8"
                autoCorrect={false}
              />
            </View>
          )}
          {multi && <BodySm style={styles.hint}>Ketuk untuk menambah/menghapus pilihan.</BodySm>}

          <FlatList
            data={filtered}
            keyExtractor={(o) => String(o.id)}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={<BodySm style={styles.empty}>{emptyText}</BodySm>}
            initialNumToRender={8}
            maxToRenderPerBatch={8}
            windowSize={7}
            removeClippedSubviews
            renderItem={({ item }) => (
              <TouchableOpacity
                style={[styles.row, item.selected && styles.rowSelected]}
                onPress={() => pick(item.id)}
                accessibilityRole="button"
                accessibilityState={{ selected: !!item.selected }}
              >
                <View style={styles.rowText}>
                  <LabelSm numberOfLines={1}>{item.label}</LabelSm>
                  {item.sublabel ? <Mono numberOfLines={1} style={styles.sublabel}>{item.sublabel}</Mono> : null}
                </View>
                {item.selected && <CheckIcon size={16} color="#1E40AF" />}
              </TouchableOpacity>
            )}
          />
        </TouchableOpacity>
      </TouchableOpacity>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1, backgroundColor: 'rgba(15,23,42,0.32)', justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: '#FFFFFF', borderTopLeftRadius: 20, borderTopRightRadius: 20,
    padding: 16, maxHeight: '78%', gap: 10,
  },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  searchBox: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 12,
    paddingHorizontal: 12, paddingVertical: 8, backgroundColor: '#FFFFFF',
  },
  searchInput: { flex: 1, fontFamily: FONT.regular, fontSize: 16, color: '#111827', paddingVertical: 2 },
  hint: { color: '#64748B' },
  empty: { color: '#64748B', paddingVertical: 16, textAlign: 'center' },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingHorizontal: 12, paddingVertical: 12,
    borderBottomWidth: 1, borderBottomColor: '#F1F5F9',
  },
  rowSelected: { backgroundColor: '#EFF6FF' },
  rowText: { flex: 1, gap: 1 },
  sublabel: { color: '#64748B' },
});
