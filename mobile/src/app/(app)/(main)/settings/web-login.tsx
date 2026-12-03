import { space } from "@labtrack/shared";
import { Stack, useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { useTranslations } from "use-intl";

import { Button } from "@/components/button";
import { FormMessage } from "@/components/form-message";
import { Screen } from "@/components/screen";
import { Paragraph, Title } from "@/components/text";
import { QrScanner } from "@/features/auth/qr-scanner";
import {
  NotConfirmedError,
  parseWebLoginQr,
  useApproveWebLogin,
  usePeekWebLogin,
  type WebAttempt,
} from "@/features/web-login/use-web-login";
import { formatDateTime } from "@/lib/dates";
import { useErrorText } from "@/lib/use-error-text";

/**
 * A doctor signs in on a computer (W1, docs/DOCTOR_WEB_PLAN.md): the computer shows a QR after
 * the password; this phone scans it, shows which computer asks, and approves only on "Yes".
 * The server accepts it only from this account's own phone session.
 */
export default function WebLoginScreen() {
  const t = useTranslations("app.webLogin");
  const tl = useTranslations("app.lock");
  const errorText = useErrorText();
  const router = useRouter();
  const peek = usePeekWebLogin();
  const approve = useApproveWebLogin(tl("prompt"));
  const [code, setCode] = useState<string | null>(null);
  const [attempt, setAttempt] = useState<WebAttempt | null>(null);
  const [scan, setScan] = useState(0); // a new scanner after a wrong or ended code

  const onCode = (qr: string) => {
    setCode(qr);
    peek.mutate(qr, { onSuccess: setAttempt });
  };
  const again = () => {
    setCode(null);
    setAttempt(null);
    peek.reset();
    approve.reset();
    setScan((n) => n + 1);
  };

  if (approve.isSuccess) {
    return (
      <Screen>
        <Stack.Screen options={{ title: t("title") }} />
        <FormMessage kind="success" text={t("done")} />
        <Paragraph muted>{t("doneHint")}</Paragraph>
        <Button label={t("close")} onPress={() => router.back()} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: t("title") }} />
      {!code ? (
        <QrScanner
          key={scan}
          parse={parseWebLoginQr}
          onCode={onCode}
          hint={t("scanHint")}
          invalidText={t("scanInvalid")}
        />
      ) : peek.error || approve.error ? (
        <View style={{ gap: space.lg }}>
          <FormMessage
            kind="error"
            text={
              approve.error instanceof NotConfirmedError
                ? t("notConfirmed")
                : errorText(peek.error ?? approve.error)
            }
          />
          <Button label={t("scanAgain")} onPress={again} />
        </View>
      ) : attempt ? (
        <View style={{ gap: space.lg }}>
          <Title>{t("confirmTitle")}</Title>
          <Paragraph>
            {t("confirmBody", {
              browser: attempt.browser ?? t("unknownBrowser"),
              time: formatDateTime(attempt.created_at),
            })}
          </Paragraph>
          {attempt.network ? (
            <Paragraph muted>{t("network", { network: attempt.network })}</Paragraph>
          ) : null}
          <FormMessage kind="warning" text={t("notYou")} />
          <Button
            label={t("approve")}
            busy={approve.isPending}
            onPress={() => approve.mutate(code)}
          />
          <Button label={t("cancel")} variant="secondary" onPress={() => router.back()} />
        </View>
      ) : (
        <Paragraph muted>{t("checking")}</Paragraph>
      )}
    </Screen>
  );
}
