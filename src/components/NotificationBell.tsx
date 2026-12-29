import { Ionicons } from '@expo/vector-icons';
import { Pressable, Text, View } from 'react-native';

import { useNotificationModal } from '@/context/NotificationModalContext';
import { useNotifications } from '@/hooks/useNotifications';
import { StyleSheet, useUnistyles, type Theme } from '@/utils/styles';

interface NotificationBellProps {
  variant?: 'desktop' | 'mobile';
}

export function NotificationBell({
  variant = 'desktop',
}: NotificationBellProps) {
  const { theme } = useUnistyles();
  const { naoLidas } = useNotifications();
  const { openModal } = useNotificationModal();

  const handlePress = () => {
    openModal();
  };

  const iconSize = variant === 'desktop' ? 24 : 26;
  const badgeSize = variant === 'desktop' ? 18 : 20;

  return (
    <Pressable
      onPress={handlePress}
      style={({ pressed }) => [
        styles.container,
        pressed && styles.pressed,
        variant === 'mobile' && styles.mobileContainer,
      ]}
      hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
      accessibilityLabel="Notificações"
      accessibilityHint={`${naoLidas} notificações não lidas`}
    >
      <Ionicons
        name={naoLidas > 0 ? 'notifications' : 'notifications-outline'}
        size={iconSize}
        color={
          variant === 'desktop' ? theme.colors.gray700 : theme.colors.white
        }
      />
      {naoLidas > 0 && (
        <View
          style={[styles.badge, { minWidth: badgeSize, height: badgeSize }]}
        >
          {/* Altura fixa: com a fonte do sistema maior, "25" quebrava em duas
              linhas e só o "2" aparecia. Sem escala (como o selo da aba
              Paradas), numa linha, e o selo alarga com o número. */}
          <Text
            style={[styles.badgeText, { fontSize: badgeSize * 0.6 }]}
            numberOfLines={1}
            allowFontScaling={false}
          >
            {naoLidas > 99 ? '99+' : naoLidas}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create((theme: Theme) => ({
  container: {
    position: 'relative',
    padding: theme.spacing.sm,
    borderRadius: theme.borderRadius.sm,
  },
  mobileContainer: {
    padding: theme.spacing.sm,
    marginRight: theme.spacing.sm,
  },
  pressed: {
    opacity: 0.7,
    backgroundColor: theme.colors.gray50,
  },
  badge: {
    position: 'absolute',
    top: theme.spacing.xs,
    right: theme.spacing.xs,
    backgroundColor: theme.colors.error,
    borderRadius: theme.borderRadius.md,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 2,
    borderWidth: 2,
    borderColor: theme.colors.white,
  },
  badgeText: {
    color: theme.colors.white,
    fontFamily: theme.typography.fontSansBold,
    textAlign: 'center',
  },
}));
