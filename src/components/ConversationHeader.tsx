import Link from "next/link";
import type { ReactNode } from "react";
import { PolychatBrand } from "./PolychatBrand";
import { UiIcon } from "./UiIcon";

export function ConversationHeader({
  back = false,
  children,
}: {
  back?: boolean;
  children?: ReactNode;
}) {
  return (
    <header className="conversations-header">
      <div className="conversations-header-inner">
        <PolychatBrand
          className="conversations-brand"
          href={back ? "/conversations" : "/"}
          label={back ? "Polychat — voltar às conversas" : "Polychat início"}
        />
        <div className="conversations-account">
          {children}
          {back ? (
            <Link className="history-back" href="/conversations">
              <UiIcon name="back" />
              Conversas
            </Link>
          ) : null}
        </div>
      </div>
    </header>
  );
}
