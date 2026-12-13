import { Modal as RNModal, View, Text, StyleSheet, Pressable, KeyboardAvoidingView, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, typography, spacing, borderRadius, shadows } from '../../lib/theme';

export const SheetModal = ({ visible, onClose, title, children }) => {
  const insets = useSafeAreaInsets();
  const bottomPad = Math.max(spacing.lg, insets.bottom + spacing.md);

  return (
    <RNModal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.avoid}
      >
        <Pressable style={styles.overlay} onPress={onClose}>
          <Pressable style={[styles.sheet, { paddingBottom: bottomPad }]} onPress={() => {}}>
            <View style={styles.handle} />
            {title && <Text style={styles.title}>{title}</Text>}
            {children}
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </RNModal>
  );
};

export const CenterModal = ({ visible, onClose, title, children }) => (
  <RNModal visible={visible} animationType="fade" transparent onRequestClose={onClose}>
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={styles.avoid}
    >
      <Pressable style={styles.centerOverlay} onPress={onClose}>
        <Pressable style={styles.centerCard} onPress={() => {}}>
          {title && <Text style={styles.centerTitle}>{title}</Text>}
          {children}
        </Pressable>
      </Pressable>
    </KeyboardAvoidingView>
  </RNModal>
);

const styles = StyleSheet.create({
  avoid: { flex: 1 },
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  centerOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: borderRadius.xl,
    borderTopRightRadius: borderRadius.xl,
    padding: spacing.gutter,
    maxHeight: '85%',
    ...shadows.lg,
  },
  handle: {
    width: 40,
    height: 4,
    backgroundColor: colors.outlineVariant,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: spacing.md,
  },
  title: {
    ...typography.titleSm,
    color: colors.onSurface,
    marginBottom: spacing.md,
  },
  centerCard: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.xl,
    padding: spacing.lg,
    marginHorizontal: spacing.lg,
    maxHeight: '75%',
    ...shadows.lg,
  },
  centerTitle: {
    ...typography.titleSm,
    color: colors.onSurface,
    marginBottom: spacing.md,
    textAlign: 'center',
  },
});
