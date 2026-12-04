# Docker Manager

Docker Manager is a Herdr window for viewing and managing local Docker containers and
Compose projects.

## Getting started

Install the plugin using the instructions in [README.md](README.md), then open it with
**Cmd+L** or search for `docker` in the Herdr command palette.

## Containers

The window discovers running and stopped containers automatically. Compose containers
are grouped by project; other containers appear under **Standalone**. Search by name,
image, project, service, or port.

Select a container to see its status, resource usage, ports, details, and logs. You can
start, stop, restart, or remove it, open a terminal, or follow its logs in a separate tab.
Removal asks for confirmation.

Hide the container list using the control beside the Docker title. With the list hidden,
use **↑ / ↓** to switch between containers matching the current filter, including those
in collapsed projects. **Details** hides or shows the resource, port, and details sections
to give the logs more space.

## Logs

**Following / Paused** controls whether the view follows new lines. Scrolling up pauses
following. **Time** toggles Docker timestamps, **Wrap** toggles line wrapping, and
**Clear** clears the displayed lines without deleting the container's logs.
**In terminal** opens a separate log stream.

Time and Wrap are remembered per container name. When the window is reopened during the
same Herdr session, the selection, filter, panel state, and displayed logs are restored.
The position in older logs is restored approximately.

## Compose projects

**Up** starts the project, and **Down** asks for confirmation before removing its
containers and networks. Down does not remove images or volumes; anonymous volumes remain
on disk but are not automatically reattached by the next Up.

**Rebuild** offers **Build only** or **Build & apply**, which recreates the selected
service after a successful build. Press **Esc** to cancel. **+ Compose** adds a project
from selected files, and **×** forgets a saved project that has no containers.

The plugin remembers discovered Compose file locations. Profiles and environment
variables supplied only during the original launch are not automatically restored.
Check them before running Compose actions.

## Notes

- Only local Docker is supported.
- The log view updates by polling; use **In terminal** for a stream.
- Copy actions show the text in a notification for selection and copying.
