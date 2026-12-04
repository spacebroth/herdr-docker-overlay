# herdr-docker-overlay

Docker Manager is a window for managing Docker containers and Compose projects in
[Herdr](https://herdr.dev).

![Docker Manager screenshot](preview.png)

## Installation

You need Herdr, Node.js, and Docker available in your `PATH`.

```sh
git clone https://github.com/spacebroth/herdr-docker-overlay.git
cd herdr-docker-overlay
node install.mjs
```

Open the window with **Cmd+L** or search for `docker` in the Herdr command palette.
If Cmd+L is already bound to another command, the installer leaves it unchanged.

## Docker daemon

The header follows the Docker connection used by the container list. Docker Desktop
and other daemons display their availability and context without needing any settings.
For the detected default Colima profile, hover for its resources or click for Start,
Stop, and configuration. Start remains available if stopping Colima removes its
context and Docker falls back to an unavailable default socket. Stopping Colima also
stops its containers and requires confirmation. The editable start command defaults to:

```sh
colima start --arch aarch64 --vm-type=vz --vz-rosetta --mount-type=virtiofs --cpu 2 --memory 2
```

CPU and RAM (GiB) can also be edited separately. Save the command or start Colima to
persist it; resource changes apply on the next start. Arguments are passed directly to
Colima, not through a shell, so shell operators and expansions are unsupported. This
control manages only the default profile. Colima may activate its Docker context on
startup unless configured otherwise in the command.

## Containers

The plugin automatically discovers running and stopped containers. Compose containers
are grouped by project; others appear under **Standalone**. Search filters the list by
name, image, project, service, or port.

Select a container to see its status, resource usage, ports, and logs. You can start,
stop, restart, or remove a container, or open a terminal inside it. Removal asks for
confirmation. **Follow logs** opens a log stream in a separate tab.

The control beside the Docker title hides the container list. When the list is hidden,
use **↑ / ↓** to switch between containers matching the filter, including those in
collapsed projects. **Details** hides the resource, port, and container details sections
to give the logs more space.

Popular images, including PostgreSQL, Redis, MongoDB, MySQL, and Nginx, have their own
icons. Other images use the Docker icon.

## Logs

- **Following / Paused** controls whether the view follows new lines. Scrolling up pauses
  following.
- **Time** shows or hides Docker timestamps.
- **Wrap** toggles line wrapping; without wrapping, horizontal scrolling is available.
- **Clear** clears the displayed lines without deleting the container's logs.
- **In terminal** opens a log stream in a separate tab.

Time and Wrap are remembered separately for each container name. When the window is
reopened during the same Herdr session, the selected container, filter, panel state, and
displayed logs are restored. The position in older logs is restored approximately.

## Compose

- **Up** starts the project and recreates changed containers when needed.
- **Down** asks for confirmation, then stops and removes the project's containers and
  networks, but not its images or volumes. Anonymous volumes remain on disk but are not
  automatically reattached by the next Up.
- **Rebuild** offers **Build only** to leave containers as they are, or **Build & apply**
  to recreate only the selected service after a successful build. Press **Esc** to cancel.
- **+ Compose** adds a project from selected files. Use **×** to remove a saved project
  with no containers from the list.

The plugin remembers the Compose file locations for discovered projects. Profiles and
environment variables supplied only during the original launch are not automatically
restored; check them before running Compose actions.

## Limitations

- The plugin is intended for local Docker.
- Logs in the window update by polling; use **In terminal** for a stream.
- Copying a port or logs shows the text in a notification, where it can be selected
  and copied.

## Checks

To run the project checks:

```sh
npm install
npm run check
```
