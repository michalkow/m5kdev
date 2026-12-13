import { Alert, Button, Card, FieldError, Form, Input, Label, TextField } from "@heroui/react";
import { useSession } from "@m5kdev/frontend/modules/auth/hooks/useSession";
import { type ReactElement, type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { useOrganizationSignup } from "../hooks/useOrganizationSignup";

export function AuthOrganizationRequired({ children }: { children: ReactNode }): ReactNode {
  const { data: session } = useSession();
  return !session || session.session.activeOrganizationId ? children : <OrganizationSignup />;
}

function OrganizationSignup(): ReactElement {
  const { t } = useTranslation("web-ui");
  const signup = useOrganizationSignup();
  const [showCreateForm, setShowCreateForm] = useState(false);
  const options = signup.options.data;
  const hasChoices = Boolean(options?.organizations.length || options?.invitations.length);
  const createForm = showCreateForm || !hasChoices;

  return (
    <main className="flex min-h-svh items-center justify-center bg-background p-6">
      <Card className="w-full max-w-md">
        <Card.Header>
          <Card.Title>{t("auth.organizationSignup.title")}</Card.Title>
          <Card.Description>{t("auth.organizationSignup.description")}</Card.Description>
        </Card.Header>
        <Card.Content className="grid gap-4">
          {!signup.verified ? (
            <p>{t("auth.organizationSignup.verifyEmail")}</p>
          ) : signup.options.isPending ? (
            <p role="status">{t("auth.organizationSignup.loading")}</p>
          ) : signup.options.isError ? (
            <>
              <p role="alert">{t("auth.organizationSignup.loadError")}</p>
              <Button variant="secondary" onPress={() => void signup.options.refetch()}>
                {t("auth.organizationSignup.retry")}
              </Button>
            </>
          ) : options ? (
            <>
              {signup.actionError ? (
                <Alert status="danger">
                  <Alert.Content>
                    <Alert.Description>
                      {t("auth.organizationSignup.actionError")}
                    </Alert.Description>
                  </Alert.Content>
                </Alert>
              ) : null}
              {!createForm ? (
                <>
                  {options.organizations.map((organization) => (
                    <Button
                      key={organization.id}
                      variant="primary"
                      isDisabled={signup.isPending}
                      onPress={() => void signup.selectOrganization(organization.id)}
                    >
                      {t("auth.organizationSignup.open", { organizationName: organization.name })}
                    </Button>
                  ))}
                  {options.invitations.map((invitation) => (
                    <div key={invitation.id} className="grid gap-2">
                      <p>
                        {t("auth.organizationSignup.invited", {
                          organizationName: invitation.name,
                        })}
                      </p>
                      <Button
                        variant="primary"
                        isDisabled={signup.isPending}
                        onPress={() => window.location.assign(invitation.url)}
                      >
                        {t("auth.organizationSignup.join", { organizationName: invitation.name })}
                      </Button>
                    </div>
                  ))}
                  {options.organizations.length === 0 ? (
                    <>
                      {options.billingRequired ? (
                        <p className="text-sm text-muted-foreground">
                          {t("auth.organizationSignup.billing")}
                        </p>
                      ) : null}
                      <Button variant="secondary" onPress={() => setShowCreateForm(true)}>
                        {t("auth.organizationSignup.create")}
                      </Button>
                    </>
                  ) : null}
                </>
              ) : (
                <Form
                  className="grid gap-4"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const name = new FormData(event.currentTarget).get("name");
                    if (typeof name === "string") void signup.createOrganization(name);
                  }}
                >
                  {options.billingRequired ? <p>{t("auth.organizationSignup.billing")}</p> : null}
                  <TextField name="name" isRequired maxLength={200} isDisabled={signup.isPending}>
                    <Label>{t("auth.organizationSignup.name")}</Label>
                    <Input />
                    <FieldError />
                  </TextField>
                  <Button type="submit" variant="secondary" isPending={signup.isPending}>
                    {t("auth.organizationSignup.create")}
                  </Button>
                  {hasChoices ? (
                    <Button
                      variant="ghost"
                      isDisabled={signup.isPending}
                      onPress={() => setShowCreateForm(false)}
                    >
                      {t("auth.organizationSignup.back")}
                    </Button>
                  ) : null}
                </Form>
              )}
            </>
          ) : null}
          <Button
            variant="ghost"
            isDisabled={signup.isPending}
            onPress={() => void signup.signOut()}
          >
            {t("auth.organizationSignup.signOut")}
          </Button>
        </Card.Content>
      </Card>
    </main>
  );
}
