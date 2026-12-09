import React, { useState } from 'react';
import { Modal, TouchableOpacity, FlatList, View, Text, StyleSheet } from 'react-native';

interface AppSelectOption {
  value: string;
  label: string;
}

interface AppSelectProps {
  label?: string;
  options: AppSelectOption[];
  selectedValue: string;
  onSelect: (value: string) => void;
  placeholder?: string;
}

// shortcut: dropdown modal core-RN saja, ganti <select> HTML; upgrade ke @react-native-picker/picker saat build native (EAS)
export const AppSelect: React.FC<AppSelectProps> = ({
  label,
  options,
  selectedValue,
  onSelect,
  placeholder = 'Pilih',
}) => {
  const [visible, setVisible] = useState(false);
  const selectedLabel = options.find(o => o.value === selectedValue)?.label;

  return (
    <View>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <TouchableOpacity style={styles.trigger} onPress={() => setVisible(true)}>
        <Text style={[styles.triggerText, !selectedLabel && styles.placeholder]}>
          {selectedLabel || placeholder}
        </Text>
        <Text style={styles.chevron}>▾</Text>
      </TouchableOpacity>

      <Modal visible={visible} transparent animationType="slide" onRequestClose={() => setVisible(false)}>
        <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={() => setVisible(false)}>
          <View style={styles.sheet}>
            <FlatList
              data={options}
              keyExtractor={item => item.value}
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={[styles.option, item.value === selectedValue && styles.optionActive]}
                  onPress={() => {
                    onSelect(item.value);
                    setVisible(false);
                  }}
                >
                  <Text style={[styles.optionText, item.value === selectedValue && styles.optionTextActive]}>
                    {item.label}
                  </Text>
                </TouchableOpacity>
              )}
            />
          </View>
        </TouchableOpacity>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  label: { fontSize: 12, color: '#666', marginBottom: 4 },
  trigger: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: '#fff',
  },
  triggerText: { fontSize: 14, color: '#333' },
  placeholder: { color: '#999' },
  chevron: { color: '#999', fontSize: 14 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    maxHeight: 320,
    paddingBottom: 20,
  },
  option: { paddingHorizontal: 20, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: '#f0f0f0' },
  optionActive: { backgroundColor: '#f0f8ff' },
  optionText: { fontSize: 14, color: '#333' },
  optionTextActive: { color: '#007AFF', fontWeight: '600' },
});

export default AppSelect;