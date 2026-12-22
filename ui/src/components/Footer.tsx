import { useRobot } from "../robot";

export function Footer() {
  const { version } = useRobot();

  return (
    <footer>
      <p className="footer-links">
        <a href="https://tinyengineer.dev" target="_blank" rel="noopener">
          tinyengineer.dev
        </a>
        <a href="https://tinyengineer.dev/docs/api/" target="_blank" rel="noopener">
          API docs
        </a>
      </p>
      <p id="fw-version">{version ? `Firmware ${version}` : "Firmware …"}</p>
    </footer>
  );
}
