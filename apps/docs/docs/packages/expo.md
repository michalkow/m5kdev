# @m5kdev/expo

Use the native components in an Expo client when a feature needs device notifications or a private support conversation.

| Task | Import |
| --- | --- |
| Request push permission and register the device | `useNativePush` from `@m5kdev/expo/hooks/useNativePush` |
| Show the signed-in member’s inbox | `NotificationInbox` from `@m5kdev/expo` |
| Mount a guest conversation | `SupportChat` from `@m5kdev/expo/modules/support/components/SupportChat` |

For push, configure the [Notification module](../modules/notification/index.md#expo)
and supply its device registration mutation to the hook. For guest Support,
configure a guest product and supply device-local private storage to the native
screen. [Add the Support screen](../modules/support/expo-clients.md)
