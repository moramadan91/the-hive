import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, BackHandler, Platform } from "react-native";
import * as Crypto from "expo-crypto";
import * as LocalAuthentication from "expo-local-authentication";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import {
  CloudError,
  createCloud,
  type Cloud,
  type Overview,
} from "./src/cloud.ts";
import { createDemo } from "./src/demo.ts";
import {
  Home,
  NewTask,
  Pair,
  Settings,
  SignIn,
  TaskPage,
  usePoll,
} from "./src/screens.tsx";
import { storage } from "./src/storage.ts";
import { Button, Loading, Screen, Words } from "./src/ui.tsx";

const real = createCloud({
  store: storage,
  random: Crypto.getRandomBytes,
  uuid: Crypto.randomUUID,
  platform: Platform.OS === "android" ? "android" : "ios",
  deviceName:
    Platform.OS === "android"
      ? (Platform.constants.Model ?? "Android phone")
      : Platform.OS === "ios" && Platform.isPad
        ? "iPad"
        : "iPhone",
});
type Page =
  | { name: "opening" | "sign_in" | "pair" | "home" | "new" | "settings" }
  | { name: "task"; id: string };

export default function App() {
  const [cloud, setCloud] = useState<Cloud>(real);
  const [page, setPage] = useState<Page>({ name: "opening" });
  const [view, setView] = useState<Overview | null>(null);
  const [problem, setProblem] = useState("");
  const [notice, setNotice] = useState("");
  const [chosen, setChosen] = useState("");
  const [front, setFront] = useState(true);
  const [lock, setLock] = useState(false);
  const [locked, setLocked] = useState(false);
  const left = useRef(0);
  const home = useCallback(() => setPage({ name: "home" }), []);
  const signedOut = useCallback((why: string) => {
    setCloud(real);
    setView(null);
    setProblem("");
    setNotice(why);
    setLock(false);
    setLocked(false);
    void storage.remove("hive.lock");
    void storage.remove("hive.ai_agreed");
    setPage({ name: "sign_in" });
  }, []);

  useEffect(() => {
    void (async () => {
      const ask = (await storage.get("hive.lock")) === "on";
      setLock(ask);
      setLocked(ask);
      setChosen((await storage.get("hive.computer")) ?? "");
      setPage({ name: (await real.open()) ? "home" : "sign_in" });
    })().catch(() => setPage({ name: "sign_in" }));
  }, []);
  useEffect(() => {
    const change = AppState.addEventListener("change", (state) => {
      setFront(state === "active");
      if (state === "background") left.current = Date.now();
      else if (state === "active" && left.current) {
        if (Date.now() - left.current > 60_000) setLocked(lock);
        left.current = 0;
      }
    });
    return () => change.remove();
  }, [lock]);

  const asked = useRef(0);
  const reload = useCallback(async () => {
    const mine = ++asked.current;
    try {
      const next = await cloud.overview();
      if (mine !== asked.current) return; // A newer one is on its way.
      setView(next);
      setProblem("");
    } catch (e) {
      if (mine !== asked.current) return;
      if (e instanceof CloudError && e.problem === "signed_out")
        signedOut(e.message);
      else setProblem((e as Error).message);
    }
  }, [cloud, signedOut]);
  const inside = !["opening", "sign_in"].includes(page.name);
  usePoll(reload, 4000, inside && front && !locked);

  const computer =
    view?.computers.find((x) => x.id === chosen) ?? view?.computers[0];
  // The first time, there is nothing to do before pairing.
  const paired = useRef(false);
  useEffect(() => {
    if (view && !view.computers.length && !paired.current && inside)
      setPage({ name: "pair" });
    if (view) paired.current = view.computers.length > 0;
  }, [view, inside]);

  useEffect(() => {
    const pressed = BackHandler.addEventListener("hardwareBackPress", () => {
      if (locked || ["opening", "sign_in", "home"].includes(page.name))
        return false;
      if (page.name === "pair" && !computer) return false;
      home();
      return true;
    });
    return () => pressed.remove();
  }, [page, locked, computer, home]);

  const signOut = () => {
    asked.current++;
    setPage({ name: "opening" });
    setLocked(false);
    void cloud.signOut().finally(() => signedOut(""));
  };
  const started = (id: string | null) => {
    void reload();
    setPage(id ? { name: "task", id } : { name: "home" });
  };
  const task =
    page.name === "task" ? view?.tasks.find((x) => x.id === page.id) : null;

  const content = locked ? (
    <Screen title="The Hive is locked">
      <Button
        title="Unlock"
        onPress={() =>
          void LocalAuthentication.authenticateAsync({
            promptMessage: "Open The Hive",
          }).then((x) => x.success && setLocked(false))
        }
      />
      <Words muted>
        If this phone no longer has a passcode, sign out and sign in again.
      </Words>
      <Button quiet title="Sign out" onPress={signOut} />
    </Screen>
  ) : page.name === "opening" ? (
    <Screen>
      <Loading />
    </Screen>
  ) : page.name === "sign_in" ? (
    <SignIn
      cloud={cloud}
      notice={notice}
      done={() => {
        paired.current = false;
        home();
      }}
      demo={() => {
        setCloud(createDemo());
        home();
      }}
    />
  ) : page.name === "pair" ? (
    <Pair
      cloud={cloud}
      front={front}
      back={computer && home}
      signOut={signOut}
      done={() => {
        void reload();
        home();
      }}
    />
  ) : page.name === "new" && computer ? (
    <NewTask
      cloud={cloud}
      computer={computer}
      front={front}
      back={home}
      started={started}
    />
  ) : page.name === "task" ? (
    task ? (
      <TaskPage
        key={task.id}
        cloud={cloud}
        task={task}
        front={front}
        back={home}
        reload={reload}
        started={started}
      />
    ) : (
      <Screen title="Task" back={home}>
        <Words muted>Your computer has the task. Its status comes next.</Words>
        <Loading />
      </Screen>
    )
  ) : page.name === "settings" ? (
    <Settings
      cloud={cloud}
      computers={view?.computers ?? []}
      lock={lock}
      setLock={async (on) => {
        if (on) {
          if (
            (await LocalAuthentication.getEnrolledLevelAsync()) ===
            LocalAuthentication.SecurityLevel.NONE
          )
            return "Set a passcode on this phone first.";
          const answer = await LocalAuthentication.authenticateAsync({
            promptMessage: "Lock The Hive",
          });
          if (!answer.success) return "";
          await storage.set("hive.lock", "on");
        } else await storage.remove("hive.lock");
        setLock(on);
        return "";
      }}
      pair={() => setPage({ name: "pair" })}
      signOut={signOut}
      deleted={() => {
        asked.current++;
        signedOut("Your account is deleted.");
      }}
      back={home}
    />
  ) : (
    <Home
      view={view}
      computer={computer}
      problem={problem}
      reload={reload}
      choose={(id) => {
        setChosen(id);
        void storage.set("hive.computer", id);
      }}
      open={(to) =>
        setPage(
          typeof to === "string" ? { name: to } : { name: "task", id: to.id },
        )
      }
    />
  );
  return (
    <SafeAreaProvider>
      <StatusBar style="auto" />
      {content}
    </SafeAreaProvider>
  );
}
